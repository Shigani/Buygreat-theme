// This module also ships as a Shopify theme asset.
const activeDialogs = new WeakMap();

function colorKey(value) {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}

/**
 * The shop palette ("Red,Sand Stone|#ff0000,#c2b280", the `layouthub.colors` metafield)
 * as a Map of colour key to hex. Names and values are trimmed: metafields saved on
 * Windows can end in "\r".
 */
export function colorMap(value) {
  const [keys = "", colors = ""] = String(value || "").split("|");
  const values = colors.split(",").map(color => color.trim());
  const map = new Map();
  keys.split(",").forEach((name, i) => {
    if (name.trim() && /^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(values[i])) map.set(colorKey(name), values[i]);
  });
  return map;
}

/**
 * The input a swatch label names: its own control, else the input just before it
 * (flat markup: input, label, input, label), else the only input of its parent.
 * A parent with several inputs is ambiguous and gives none.
 */
export function swatchInput(label) {
  if (label.control) return label.control;
  const previous = label.previousElementSibling;
  if (previous?.tagName === "INPUT") return previous;
  const inputs = label.parentElement?.querySelectorAll("input") || [];
  return inputs.length === 1 ? inputs[0] : null;
}

/**
 * Wires swatch labels and quick view buttons inside `root`; returns the cleanup.
 * `editor`: the editor canvas, where the editor's own click handler must still see a
 * quick view click (to select the block), so the click is not stopped.
 * `exclude`: a selector whose subtree is never decorated (the editor's hidden export
 * copy, whose HTML is saved and published).
 */
export function installProductView(root, { colors = "", loadProduct, baseUrl, editor = false, exclude } = {}) {
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const palette = colorMap(colors);
  for (const [key, color] of palette) root.style.setProperty("--lh-swc-" + key, color);

  function labelSwatch(label) {
    const key = label.style.backgroundColor.match(/var\(--lh-swc-([^,)]+)/)?.[1];
    if (!key || label.textContent.trim() || (exclude && label.closest(exclude))) return;
    // The input carries the original option name, even when Shopify handleized
    // punctuation or accents in the CSS key.
    const name = swatchInput(label)?.value.trim() || key.replace(/-/g, " ");
    const color = palette.get(colorKey(name));
    label.setAttribute("aria-label", name);
    if (color) label.style.setProperty("--lh-swc-" + key, color);
    else label.textContent = name;
  }
  const selector = 'label[style*="--lh-swc-"]';
  function labelTree(node) {
    if (node.matches?.(selector)) labelSwatch(node);
    node.querySelectorAll?.(selector).forEach(labelSwatch);
  }
  labelTree(root);
  const observer = new win.MutationObserver(records => {
    for (const record of records) record.addedNodes.forEach(labelTree);
  });
  observer.observe(root, { childList: true, subtree: true });

  let closeActive;
  function element(tag, text) {
    const el = doc.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function showProduct(body, data, url) {
    const variants = Array.from(data.querySelectorAll("[data-id]"), el => ({
      ...el.dataset, options: JSON.parse(el.dataset.options),
    }));
    if (!variants.length) throw new Error("Product unavailable");
    const initial = variants.find(v => v.id === (url.searchParams.get("variant") || data.dataset.selected)) || variants[0];
    const selected = [...initial.options];
    const image = element("img");
    image.alt = data.dataset.title;
    const title = element("h2", data.dataset.title);
    const price = element("p");
    price.setAttribute("aria-live", "polite");
    const form = element("form");
    form.method = "post";
    form.action = (win.Shopify?.routes?.root || "/") + "cart/add";
    const id = element("input");
    id.type = "hidden";
    id.name = "id";
    const add = element("button");
    add.type = "submit";
    const status = element("p");
    status.setAttribute("role", "status");
    form.append(id);
    const buttons = [];
    const refresh = () => {
      const variant = variants.find(v => v.options.every((value, i) => value === selected[i]));
      id.value = variant?.id || "";
      price.textContent = variant?.price || "";
      const src = variant?.image || data.dataset.image;
      image.hidden = !src;
      if (src) image.src = src;
      const available = variant?.available === "true";
      status.textContent = available ? "In stock" : variant ? "Sold out" : "Unavailable";
      add.disabled = !available || Boolean(loadProduct);
      add.textContent = "Add to cart";
      for (const { button, index, value } of buttons) button.setAttribute("aria-pressed", String(selected[index] === value));
    };
    JSON.parse(data.dataset.options).forEach((name, index) => {
      if (variants.length === 1 && selected[index] === "Default Title") return;
      const field = element("fieldset");
      field.append(element("legend", name));
      for (const value of new Set(variants.map(v => v.options[index]))) {
        const button = element("button", value);
        button.type = "button";
        const color = palette.get(colorKey(value));
        if (color) {
          const chip = element("i");
          chip.style.backgroundColor = color;
          button.prepend(chip);
        }
        button.onclick = () => { selected[index] = value; refresh(); };
        field.append(button);
        buttons.push({ button, index, value });
      }
      form.append(field);
    });
    form.onsubmit = event => {
      if (add.disabled) event.preventDefault();
    };
    form.append(status, add);
    refresh();
    body.replaceChildren(image, title, price, form);
  }

  async function open(trigger) {
    activeDialogs.get(doc)?.();
    const dialog = element("dialog");
    dialog.className = "lh-v2-product-dialog";
    dialog.setAttribute("aria-label", "Quick view");
    const close = element("button", "Close");
    close.type = "button";
    const body = element("div", "Loading product…");
    body.setAttribute("aria-live", "polite");
    dialog.append(close, body);
    doc.body.append(dialog);
    const controller = new AbortController();
    const overflow = doc.documentElement.style.overflow;
    const dismiss = () => {
      controller.abort();
      dialog.remove();
      doc.documentElement.style.overflow = overflow;
      trigger.focus({ preventScroll: true });
      closeActive = null;
      activeDialogs.delete(doc);
    };
    closeActive = dismiss;
    activeDialogs.set(doc, dismiss);
    close.onclick = dismiss;
    dialog.oncancel = event => { event.preventDefault(); dismiss(); };
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dismiss();
    };
    dialog.showModal();
    doc.documentElement.style.overflow = "hidden";
    const timeout = win.setTimeout(() => controller.abort(), 15000);
    try {
      const url = new URL(trigger.dataset.url, baseUrl || doc.baseURI);
      const handle = url.pathname.match(/\/products\/([^/]+)\/?$/)?.[1];
      if (!handle) throw new Error("Invalid product URL");
      let html;
      if (loadProduct) {
        html = await loadProduct(decodeURIComponent(handle), controller.signal);
      } else {
        if (url.origin !== win.location.origin) throw new Error("Invalid product origin");
        const localeRoot = win.Shopify?.routes?.root || "/";
        if (url.pathname.startsWith("/products/")) url.pathname = localeRoot + url.pathname.slice(1);
        url.searchParams.set("view", "layouthub-quickview");
        const response = await win.fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("Product unavailable");
        html = await response.text();
      }
      if (!dialog.isConnected) return;
      const product = new win.DOMParser().parseFromString(html, "text/html").querySelector("[data-lh-quick-product]");
      if (product?.dataset.handle !== decodeURIComponent(handle) || controller.signal.aborted) throw new Error("Product unavailable");
      showProduct(body, product, url);
    } catch {
      if (dialog.isConnected) {
        body.textContent = "This product could not be loaded. ";
        const retry = element("button", "Try again");
        retry.onclick = () => open(trigger);
        body.append(retry);
      }
    } finally {
      win.clearTimeout(timeout);
    }
  }

  const onClick = event => {
    const trigger = event.target.closest?.(".eb-btn-quickview[data-url], .lh-btn-quickview[data-url]");
    if (!trigger) return;
    event.preventDefault();
    if (!editor) event.stopImmediatePropagation();
    void open(trigger);
  };
  root.addEventListener("click", onClick, true);
  return () => {
    closeActive?.();
    root.removeEventListener("click", onClick, true);
    observer.disconnect();
    for (const key of palette.keys()) root.style.removeProperty("--lh-swc-" + key);
  };
}

const initialised = new WeakSet();

/**
 * Installs the storefront behaviour on every LayoutHub section of `doc` not yet
 * installed. Safe to call again: a section keeps one set of listeners.
 */
export function initProductViews(doc) {
  for (const marker of doc.querySelectorAll("[data-lh-product-colors]")) {
    const root = marker.closest(".shopify-section");
    if (!root || initialised.has(root)) continue;
    initialised.add(root);
    installProductView(root, { colors: marker.dataset.lhProductColors });
  }
}

if (typeof document !== "undefined") {
  initProductViews(document);
  // The theme editor replaces a section's element when its settings change.
  document.addEventListener("shopify:section:load", () => initProductViews(document));
}
