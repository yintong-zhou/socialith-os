// YIN-88: only a local server answers. DNS is a table, and a request that passes the address rule is sent to that server.
import { createServer, request as httpRequest, type IncomingMessage, type RequestOptions, type Server } from 'node:http'
import type { AddressInfo, LookupFunction } from 'node:net'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'

const names = vi.hoisted(() => ({ table: {} as Record<string, { address: string; family: number }[]>, port: 0 }))
vi.mock('node:dns', () => ({
  lookup: (name: string, _options: object, done: (error: Error | null, addresses?: object[]) => void) =>
    setImmediate(() => names.table[name] ? done(null, names.table[name]) : done(new Error('ENOTFOUND')))
}))
vi.mock('node:https', () => ({
  request: (url: URL, options: RequestOptions & { lookup: LookupFunction }, done: (response: IncomingMessage) => void) => httpRequest({
    ...options, host: url.hostname, path: url.pathname + url.search, port: names.port,
    lookup: (name, asked, connect) => options.lookup(name, asked, (error, address, family) =>
      error ? connect(error, '', 0) : Array.isArray(address) ? connect(null, [{ address: '127.0.0.1', family: 4 }]) : connect(null, '127.0.0.1', family))
  }, done)
}))
const { missingPages } = await import('./source-check')

const ipv4 = (address: string) => ({ address, family: 4 })
const ipv6 = (address: string) => ({ address, family: 6 })
let server: Server
let requests: IncomingMessage[]
let connections: number
let open: number
let most: number
beforeAll(async () => {
  server = createServer((request, response) => {
    requests.push(request)
    const [, code, target] = /^\/(\d+)(?:\/to\/(.+))?/.exec(request.url!) ?? []
    most = Math.max(most, ++open)
    response.on('close', () => { open-- })
    if (code === '0') return
    setTimeout(() => response.writeHead(Number(code), target ? { location: decodeURIComponent(target) } : {}).end('x'.repeat(100_000)), 20)
  }).on('connection', () => { connections++ })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  names.port = (server.address() as AddressInfo).port
})
afterAll(() => { server.closeAllConnections(); server.close() })
beforeEach(() => {
  requests = []
  connections = open = most = 0
  names.table = { 'site.test': [ipv4('93.184.215.14'), ipv6('2606:2800:21f:cb07::1')], 'router.test': [ipv4('192.168.1.1')] }
})
const site = (path: string) => 'https://site.test' + path
const to = (target: string, code = 302) => site(`/${code}/to/${encodeURIComponent(target)}`)

it('reports only the pages whose site says they do not exist', async () => {
  const paths = ['/404', '/410', '/200', '/401', '/403', '/429', '/500', '/503', '/304', '/302']
  expect((await missingPages([...paths.map(site), 'https://unknown.test/404'])).sort()).toEqual([site('/404'), site('/410')])
})

it('sends a bare GET, asks once for each address and a few at a time', async () => {
  const pages = Array.from({ length: 12 }, (_, index) => site(`/404/${index}#part`))
  expect(await missingPages([...pages, ...pages])).toHaveLength(12)
  expect(requests).toHaveLength(12)
  expect(most).toBeLessThanOrEqual(4)
  expect(requests[0]!.method).toBe('GET')
  expect(Object.keys(requests[0]!.headers).sort()).toEqual(['accept', 'connection', 'host', 'user-agent'])
  expect(requests[0]!.headers['user-agent']).toBe('link-check')
  expect(requests[0]!.url).not.toContain('part')
})

it('follows at most three redirects, also relative ones and with a query', async () => {
  const chain = (length: number): string => length ? '/301/to/' + encodeURIComponent(chain(length - 1)) : '/404?from=old'
  expect(await missingPages([site(chain(3)), site(chain(4)), to(site('/200')), to(site('/410'), 308)])).toEqual(expect.arrayContaining([site(chain(3)), to(site('/410'), 308)]))
  expect(await missingPages([site(chain(4))])).toEqual([])
})

it('never contacts an address with a query of the AI, another port, credentials, plain HTTP or an IP address', async () => {
  const refused = ['https://site.test/404?note=private', 'https://site.test:8443/404', 'https://user:pass@site.test/404', 'http://site.test/404', 'https://127.0.0.1/404',
    'https://2130706433/404', 'https://0x7f.1/404', 'https://93.184.215.14/404', 'https://[::1]/404', 'https://[::ffff:127.0.0.1]/404', 'not an address']
  expect(await missingPages(refused)).toEqual([])
  expect(connections).toBe(0)
  expect(await missingPages(refused.map((target) => to(target)).filter((target) => !target.includes('note')))).toEqual([])
  // Only the first address of each one, never where it leads.
  expect(requests.every(({ url }) => url!.startsWith('/302/to/'))).toBe(true)
})

it.each([
  ['0.0.0.0'], ['10.1.2.3'], ['100.64.0.1'], ['127.0.0.1'], ['169.254.169.254'], ['172.16.0.1'], ['172.31.255.255'], ['192.0.0.8'], ['192.168.1.1'], ['198.18.0.1'], ['224.0.0.1'],
  ['255.255.255.255'], ['::'], ['::1'], ['::ffff:127.0.0.1'], ['::ffff:93.184.215.14'], ['64:ff9b::a00:1'], ['fc00::1'], ['fd12:3456::1'], ['fe80::1'], ['ff02::1'], ['2001::1'], ['2001:db8::1'], ['2002:7f00:1::1']
])('sends nothing to a name that resolves to %s, alone, beside a public address or after a redirect', async (address) => {
  const entry = address.includes(':') ? ipv6(address) : ipv4(address)
  names.table['alone.test'] = [entry]
  names.table['mixed.test'] = [ipv4('93.184.215.14'), entry]
  expect(await missingPages(['https://alone.test/404', 'https://mixed.test/404'])).toEqual([])
  expect(connections).toBe(0)
  expect(await missingPages([to('https://alone.test/404')])).toEqual([])
  expect(connections).toBe(1)
})

it('accepts public addresses at the edge of the reserved ranges', async () => {
  const edges = ['9.255.255.255', '11.0.0.1', '100.63.255.255', '100.128.0.1', '172.15.0.1', '172.32.0.1', '198.20.0.1', '223.255.255.255', '2001:200::1', '2606:4700::1', '2a00::1']
  for (const [index, address] of edges.entries()) names.table[`edge${index}.test`] = [address.includes(':') ? ipv6(address) : ipv4(address)]
  expect(await missingPages(edges.map((_, index) => `https://edge${index}.test/404`))).toHaveLength(edges.length)
})

it('gives up on a site that never answers, without a warning', async () => {
  const deadline = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal)
  const check = missingPages([site('/0')])
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  deadline.abort()
  expect(await check).toEqual([])
  expect(timeout).toHaveBeenCalledWith(10_000)
  timeout.mockRestore()
})
