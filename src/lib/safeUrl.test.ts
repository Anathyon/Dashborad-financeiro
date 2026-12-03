import { safeHttpUrl } from './safeUrl'

describe('safeHttpUrl', () => {
  it('aceita http e https', () => {
    expect(safeHttpUrl('https://a.com/x?y=1')).toBe('https://a.com/x?y=1')
    expect(safeHttpUrl('http://a.com/')).toBe('http://a.com/')
  })
  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<script>', 'vbscript:x', '//evil.com', 'not a url', '', undefined, null])(
    'rejeita %s', (v) => expect(safeHttpUrl(v as string)).toBeUndefined())
})
