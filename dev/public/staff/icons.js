const paths = {
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  credits: '<path d="M9.300 8.200C7.600 5.500 7.600 2.400 9 2.200c1.500-.200 2.300 2.700 2.300 5.200M12.700 7.400c0-2.500.800-5.400 2.300-5.200 1.400.200 1.400 3.300-.3 6"/><circle cx="12" cy="14.600" r="7"/><path d="M10 17.600v-5.200M10 14.200c.700-1.300 2-1.900 3.700-1.700"/>',
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML = paths[name]
  return svg
}
