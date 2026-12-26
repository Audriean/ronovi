(() => {
  const NAMES = /Roblox|ROBLOX|Robux/
  const KEEP = '[data-ryzon-keep],.ryzon-gate,input,textarea,script,style,[class*="display-name"],[class*="user-name"],[class*="username"]:not(.page-content),[class*="description"],[class*="message-body"],[class*="creator-name"],.item-card-name,.item-details-name-row,.item-details-creator-container .text-label'
  const swap = text => text
    .replace(/(?:©\s*\d{4}\s*)?Roblox Corporation\. Roblox, the Roblox logo.*countries\./s, 'Rovix LLC. Not affiliated with, endorsed by or connected to Roblox Corporation.')
    .replace(/(\b(?:to|with|of|from) )?Roblox Corporation/g, (all, before) => before ? all : 'Rovix LLC')
    .replace(/Roblox(?! Corporation)/g, 'Rovix').replace(/ROBLOX/g, 'ROVIX').replace(/Robux/g, 'Credits')

  function text(node) {
    if (!NAMES.test(node.nodeValue) || node.parentElement?.closest(KEEP)) return
    const next = swap(node.nodeValue)
    if (next !== node.nodeValue) node.nodeValue = next
  }
  function attributes(element) {
    for (const name of ['title', 'aria-label', 'alt', 'placeholder']) {
      const value = element.getAttribute(name)
      if (value && NAMES.test(value)) element.setAttribute(name, swap(value))
    }
  }
  function visit(root) {
    if (root.nodeType === Node.TEXT_NODE) return text(root)
    if (root.nodeType !== Node.ELEMENT_NODE) return
    attributes(root)
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) walker.currentNode.nodeType === Node.TEXT_NODE ? text(walker.currentNode) : attributes(walker.currentNode)
  }
  visit(document.documentElement)
  new MutationObserver(changes => {
    for (const change of changes) {
      if (change.type === 'characterData') text(change.target)
      else change.addedNodes.forEach(visit)
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true })
})()
