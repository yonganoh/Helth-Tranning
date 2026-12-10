import { describe, expect, it } from 'vitest'
import { kgToLb, lbToKg, parseWeight } from './session'

describe('lb 입력', () => {
  it('lb를 kg으로 바꾼다', () => {
    expect(lbToKg(100)).toBe(45.36)
    expect(lbToKg(45)).toBe(20.41)
    expect(kgToLb(45.36)).toBe(100)
  })
  it('숫자 뒤에 lb·파운드를 붙이면 kg으로, kg을 붙이면 그대로', () => {
    expect(parseWeight('100lb')).toBe(45.36)
    expect(parseWeight('100 LBS')).toBe(45.36)
    expect(parseWeight('100파운드')).toBe(45.36)
    expect(parseWeight('60kg', true)).toBe(60)
    expect(parseWeight('62,5')).toBe(62.5)
  })
  it('lb로 적기를 켜면 단위 없는 숫자를 lb로 본다', () => {
    expect(parseWeight('100', true)).toBe(45.36)
    expect(parseWeight('100', false)).toBe(100)
  })
  it('엉뚱한 글은 예전처럼 0', () => {
    expect(parseWeight('abc')).toBe(0)
    expect(parseWeight('-5lb')).toBe(0)
  })
})
