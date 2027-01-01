import { lookup } from 'node:dns'
import type { IncomingMessage } from 'node:http'
import { request } from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { externalUrl } from '../ipc'

// Asks the sites an AI named as sources whether the page is there (YIN-88). Nobody clicked, so the limits below matter (SECURITY.md, T22).

/** For one address, redirects included. */
const TIMEOUT = 10_000
const AT_A_TIME = 4
const MAX_REDIRECTS = 3

const reserved = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
] as const) reserved.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) reserved.addSubnet(network, prefix, 'ipv6')
/** The only public range of IPv6. What is outside it is local, or hides an IPv4 address. */
const globalIpv6 = new BlockList()
globalIpv6.addSubnet('2000::', 3, 'ipv6')

const isPublic = (address: string, family: number): boolean =>
  family === 4 ? !reserved.check(address, 'ipv4') : globalIpv6.check(address, 'ipv6') && !reserved.check(address, 'ipv6')

/** Node connects to what this returns, so a name cannot pass the check with one address and be reached at another. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    const [first] = addresses ?? []
    if (error || !first || !addresses.every(({ address, family }) => isPublic(address, family))) callback(error ?? new Error('Not a public address'), '', 0)
    else if (options.all) callback(null, addresses)
    else callback(null, first.address, first.family)
  })
}

/** Null for an address that is never contacted. Node does not look up an IP address, so the check above would not see it. */
function reachable(value: string): URL | null {
  const parsed = externalUrl.safeParse(value)
  if (!parsed.success) return null
  const url = new URL(parsed.data)
  return url.port || url.hostname.startsWith('[') || isIP(url.hostname) ? null : url
}

/** The status and the headers. The page itself is not read. GET, because some sites answer HEAD with 404. */
const ask = (url: URL, signal: AbortSignal) => new Promise<IncomingMessage>((resolve, reject) => {
  const sent = request(url, { agent: false, signal, lookup: publicLookup, headers: { 'user-agent': 'link-check', accept: '*/*' } }, (response) => {
    response.on('error', () => {})
    response.destroy()
    resolve(response)
  })
  sent.on('error', reject)
  sent.end()
})

async function isMissing(address: string): Promise<boolean> {
  let url = reachable(address)
  // The model read private data and untrusted pages: a query it wrote could carry the first to the second.
  if (url?.search) return false
  const signal = AbortSignal.timeout(TIMEOUT)
  try {
    for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
      const { statusCode = 0, headers: { location } } = await ask(url, signal)
      if (statusCode === 404 || statusCode === 410) return true
      if (statusCode < 300 || statusCode > 399 || !location) return false
      url = reachable(new URL(location, url).href)
    }
  } catch {
    // Unknown: a site that refuses, fails or takes too long says nothing about the page.
  }
  return false
}

/** Those of the addresses whose site says that the page does not exist. Any other outcome is unknown, never "verified". */
export async function missingPages(addresses: readonly string[]): Promise<string[]> {
  const queue = [...new Set(addresses)]
  const missing: string[] = []
  await Promise.all(Array.from({ length: AT_A_TIME }, async () => {
    for (let address = queue.shift(); address !== undefined; address = queue.shift()) if (await isMissing(address)) missing.push(address)
  }))
  return missing
}
