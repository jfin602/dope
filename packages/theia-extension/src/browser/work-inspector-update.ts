/** Reconcile a fresh Inspector projection without replacing the nodes a reader is using. */
export function updateInspector(current: HTMLElement, fresh: HTMLElement, scrollRoot: HTMLElement): void {
    const active = document.activeElement;
    const selection = window.getSelection();
    const range = selection?.rangeCount && current.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : undefined;
    const scrolls = [scrollRoot, ...Array.from(scrollRoot.querySelectorAll<HTMLElement>('*'))]
        .filter(node => node.scrollHeight > node.clientHeight || node.scrollWidth > node.clientWidth)
        .map(node => {
            const bottom = node.scrollHeight - node.clientHeight - node.scrollTop <= 2;
            const items = Array.from(node.querySelectorAll<HTMLElement>('[data-inspector-key]'));
            const anchor = items.find(item => item.getBoundingClientRect().top >= node.getBoundingClientRect().top &&
                item.getBoundingClientRect().bottom <= node.getBoundingClientRect().bottom) ??
                items.find(item => item.getBoundingClientRect().bottom > node.getBoundingClientRect().top &&
                    item.getBoundingClientRect().top < node.getBoundingClientRect().bottom);
            return { node, top: node.scrollTop, left: node.scrollLeft, bottom, anchor,
                offset: anchor && anchor.getBoundingClientRect().top - node.getBoundingClientRect().top };
        });
    patch(current, fresh, selection);
    if (range && range.startContainer.isConnected && range.endContainer.isConnected) {
        selection!.removeAllRanges(); selection!.addRange(range);
    }
    if (active instanceof HTMLElement && current.contains(active) && document.activeElement !== active)
        active.focus({ preventScroll: true });
    for (const scroll of scrolls) {
        scroll.node.scrollLeft = scroll.left;
        scroll.node.scrollTop = scroll.bottom ? scroll.node.scrollHeight - scroll.node.clientHeight :
            scroll.anchor?.isConnected && scroll.offset !== undefined ?
                scroll.top + scroll.anchor.getBoundingClientRect().top - scroll.node.getBoundingClientRect().top - scroll.offset :
                scroll.top;
    }
}

function patch(current: Node, fresh: Node, selection: Selection | null): void {
    if (current.nodeType === Node.TEXT_NODE) {
        if (current.textContent !== fresh.textContent && !selection?.containsNode(current, true))
            current.textContent = fresh.textContent;
        return;
    }
    if (!(current instanceof HTMLElement) || !(fresh instanceof HTMLElement)) return;
    for (const attribute of Array.from(current.attributes))
        if (attribute.name !== 'open' && !fresh.hasAttribute(attribute.name)) current.removeAttribute(attribute.name);
    for (const attribute of Array.from(fresh.attributes))
        if (attribute.name !== 'open' && current.getAttribute(attribute.name) !== attribute.value)
            current.setAttribute(attribute.name, attribute.value);
    if (current instanceof HTMLButtonElement && fresh instanceof HTMLButtonElement) current.disabled = fresh.disabled;
    current.onclick = fresh.onclick;
    const old = Array.from(current.childNodes);
    const used = new Set<Node>();
    for (const [index, next] of Array.from(fresh.childNodes).entries()) {
        const key = next instanceof HTMLElement && next.dataset.inspectorKey;
        const match = key ? old.find(node => node instanceof HTMLElement && node.dataset.inspectorKey === key) :
            old[index]?.nodeType === next.nodeType && old[index]?.nodeName === next.nodeName &&
                !(old[index] instanceof HTMLElement && old[index].dataset.inspectorKey) ? old[index] :
                old.find(node => !used.has(node) && node.nodeType === next.nodeType && node.nodeName === next.nodeName &&
                    !(node instanceof HTMLElement && node.dataset.inspectorKey));
        const candidate = match && !used.has(match) ? match : undefined;
        if (candidate) {
            used.add(candidate);
            if (current.childNodes[index] !== candidate) current.insertBefore(candidate, current.childNodes[index] ?? null);
            patch(candidate, next, selection);
        } else current.insertBefore(next, current.childNodes[index] ?? null);
    }
    for (const node of old) if (!used.has(node)) node.parentNode?.removeChild(node);
}
