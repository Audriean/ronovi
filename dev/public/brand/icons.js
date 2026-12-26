// The menu and header icons in the styles offered under Settings > Browser preferences. "detail" lines stay visible inside filled shapes.
(() => {
  const ICONS = {
    home: ['M4 11l8-7 8 7v9h-5.500v-6h-5v6H4z'],
    profile: ['M9 3h6v6H9z', 'M6 20v-5a3.500 3.500 0 0 1 3.500-3.500h5A3.500 3.500 0 0 1 18 15v5z'],
    plus: ['M12 3l8 4.500v9L12 21l-8-4.500v-9z', '!M10 16V8.500h2.500a2.300 2.300 0 0 1 0 4.600H10'],
    messages: ['M3 5h18v12h-6l-3 3-3-3H3z', '!M8 9h8M8 13h8'],
    friends: ['M5 5h5v5H5z', 'M14 5h5v5h-5z', 'M3 19v-3a3 3 0 0 1 3-3h2.500a3 3 0 0 1 3 3v3z', 'M12.500 19v-3a3 3 0 0 1 3-3H18a3 3 0 0 1 3 3v3z'],
    avatar: ['M10 3h4v4h-4z', 'M8 9h8l2 6h-2.500L15 13v8h-6v-8l-.500 2H6z'],
    inventory: ['M6 8.500A4.500 4.500 0 0 1 10.500 4h3A4.500 4.500 0 0 1 18 8.500V20H6z', '!M9 12h6v4H9zM10 8h4'],
    trade: ['M4 8h12V4.500L21 9.500H4z', 'M20 16H8v3.500L3 14.500h17z'],
    communities: ['M9.500 4h5v5h-5z', 'M3.500 7h4v4h-4z', 'M16.500 7h4v4h-4z', 'M7.500 20v-5a3 3 0 0 1 3-3h3a3 3 0 0 1 3 3v5z', 'M2 18v-3a2 2 0 0 1 2-2h2v5z', 'M22 18v-3a2 2 0 0 0-2-2h-2v5z'],
    download: ['M10 3h4v8h4l-6 6-6-6h4z', 'M4 19h16v1.500H4z'],
    staff: ['M12 3l7.500 3v5.500c0 4.500-3 7.800-7.500 9.500-4.500-1.700-7.500-5-7.500-9.500V6z', '!M9 12l2.200 2.200L15.200 10'],
    bell: ['M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7z', 'M10 19.500h4a2 2 0 0 1-4 0z'],
    settings: ['M10 3h4l.600 2.600 2.300 1.300 2.500-.800 2 3.500-1.900 1.800v2.200l1.900 1.800-2 3.500-2.500-.800-2.300 1.300L14 22h-4l-.600-2.600-2.300-1.300-2.500.800-2-3.500 1.900-1.800v-2.200L2.600 9.600l2-3.500 2.500.800 2.300-1.300z', '!M9.200 12.500a2.800 2.800 0 1 0 5.600 0a2.800 2.800 0 1 0-5.600 0z'],
  }
  window.rovixIcon = (name, style = 'outline') => `<svg class="rovix-icon ${style}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name].map(path => path[0] === '!' ? `<path class="detail" d="${path.slice(1)}"/>` : `<path d="${path}"/>`).join('')}</svg>`
})()
