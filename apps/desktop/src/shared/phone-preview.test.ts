import { describe, expect, it } from 'vitest'
import { phonePreviewLayout } from './phone-preview'
import type { StudioAsset } from './studio'

const asset = (id: string, mime: string): StudioAsset => ({ id, originalName: `${id}.file`, mime, size: 1, origin: 'imported' })
const png = asset('a', 'image/png')
const jpg = asset('b', 'image/jpeg')
const mp4 = asset('c', 'video/mp4')
const library = [png, jpg, mp4]

describe('phonePreviewLayout', () => {
  it('asks for a format first', () => {
    expect(phonePreviewLayout(null, ['a'], library)).toEqual({ kind: null, media: [], issue: 'noFormat' })
  })

  it('reports missing media for every format', () => {
    expect(phonePreviewLayout('image', [], library)).toEqual({ kind: 'feed', media: [], issue: 'noMedia' })
    expect(phonePreviewLayout('carousel', [], library)).toEqual({ kind: 'feed', media: [], issue: 'noMedia' })
    expect(phonePreviewLayout('reel', [], library)).toEqual({ kind: 'reel', media: [], issue: 'noMedia' })
  })

  it('shows one image as a feed post', () => {
    expect(phonePreviewLayout('image', ['a'], library)).toEqual({ kind: 'feed', media: [png], issue: null })
  })

  it('flags an image post with a video or extra media', () => {
    expect(phonePreviewLayout('image', ['c'], library)).toEqual({ kind: 'feed', media: [], issue: 'mediaForImage' })
    expect(phonePreviewLayout('image', ['b', 'a'], library)).toEqual({ kind: 'feed', media: [jpg], issue: 'mediaForImage' })
  })

  it('keeps carousel order and needs at least two items', () => {
    expect(phonePreviewLayout('carousel', ['c', 'a', 'b'], library)).toEqual({ kind: 'feed', media: [mp4, png, jpg], issue: null })
    expect(phonePreviewLayout('carousel', ['a'], library)).toEqual({ kind: 'feed', media: [png], issue: 'mediaForCarousel' })
  })

  it('shows one MP4 as a Reel and rejects other media', () => {
    expect(phonePreviewLayout('reel', ['c'], library)).toEqual({ kind: 'reel', media: [mp4], issue: null })
    expect(phonePreviewLayout('reel', ['a'], library)).toEqual({ kind: 'reel', media: [], issue: 'mediaForReel' })
    expect(phonePreviewLayout('reel', ['c', 'a'], library)).toEqual({ kind: 'reel', media: [mp4], issue: 'mediaForReel' })
  })

  it('reports media removed from the library before format rules', () => {
    expect(phonePreviewLayout('carousel', ['a', 'gone', 'b'], library)).toEqual({ kind: 'feed', media: [png, jpg], issue: 'assetMissing' })
    expect(phonePreviewLayout('reel', ['gone'], library)).toEqual({ kind: 'reel', media: [], issue: 'assetMissing' })
  })
})
