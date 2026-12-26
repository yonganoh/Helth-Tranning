import { cleanVideoUrl, videoSite } from './video'

test('공유 문구에서 주소만 꺼내고 추적용 꼬리표는 뗀다', () => {
  expect(cleanVideoUrl(' https://www.instagram.com/reel/abc/?igsi=OGRh ')).toBe('https://www.instagram.com/reel/abc/')
  expect(cleanVideoUrl('이 영상 봐 https://youtu.be/abc?si=xyz&t=30')).toBe('https://youtu.be/abc?t=30')
  expect(cleanVideoUrl('https://www.youtube.com/watch?v=abc&feature=share')).toBe('https://www.youtube.com/watch?v=abc')
  expect(cleanVideoUrl('youtu.be/abc')).toBe('https://youtu.be/abc')
})

test('웹 주소가 아니면 받지 않는다', () => {
  for (const bad of ['', '데드리프트', 'javascript:alert(1)', 'file:///etc/passwd', 'https://', 'http://localhost']) expect(cleanVideoUrl(bad)).toBeNull()
})

test('사이트 이름을 보여 준다', () => {
  expect(videoSite('https://www.instagram.com/reel/a/')).toBe('인스타그램')
  expect(videoSite('https://m.youtube.com/watch?v=a')).toBe('유튜브')
  expect(videoSite('https://youtu.be/a')).toBe('유튜브')
  expect(videoSite('https://notyoutube.com/a')).toBe('notyoutube.com')
})
