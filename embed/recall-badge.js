const home = new URL("../", import.meta.url);
export class RecallBadge extends HTMLElement {
  static observedAttributes = ["query", "agency"];
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = ":host{display:inline-block;max-width:100%}a{display:inline-flex;align-items:center;gap:.65em;max-width:100%;box-sizing:border-box;border:1px solid #bdc9c5;border-radius:4px;background:white;padding:.8em 1em;color:#111318;font:600 13px/1.45 system-ui,sans-serif;text-decoration:none;overflow-wrap:anywhere}a:hover{text-decoration:underline}i{width:8px;height:8px;flex:none;border:1px solid #63726c;border-radius:50%}i[data-ready]{background:#0f6e6e;border-color:#0f6e6e}small{display:block;color:#525866;font:11px/1.5 system-ui}b{font-weight:600}";
    this.link = document.createElement("a");
    this.dot = document.createElement("i");
    const label = document.createElement("span");
    this.text = document.createElement("b");
    this.text.setAttribute("role", "status");
    const by = document.createElement("small");
    by.textContent = "View in RecallDesk ↗";
    label.append(this.text, by);
    this.link.append(this.dot, label);
    this.shadowRoot.append(style, this.link);
  }
  connectedCallback() { this.scheduleUpdate(); }
  disconnectedCallback() { this.controller?.abort(); }
  attributeChangedCallback() { if (this.isConnected) this.scheduleUpdate(); }
  scheduleUpdate() {
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.isConnected) this.update();
    });
  }
  async update() {
    this.controller?.abort();
    const controller = this.controller = new AbortController();
    const agency = this.getAttribute("agency") || "fda";
    const query = (this.getAttribute("query") || "").trim().slice(0,300);
    const url = new URL(home);
    url.search = new URLSearchParams({ agency: agency === "cpsc" ? "cpsc" : "fda-food", query });
    url.hash = "ledger";
    this.link.href = url;
    this.dot.removeAttribute("data-ready");
    this.text.textContent = "Checking " + agency.toUpperCase() + "…";
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      if (!["fda","cpsc"].includes(agency)) throw Error("Unsupported agency");
      const api = agency === "cpsc" ? new URL("https://www.saferproducts.gov/RestWebServices/Recall") : new URL("https://api.fda.gov/food/enforcement.json");
      const term = '"' + query.replace(/([\\"])/g, "\\$1") + '"';
      api.search = agency === "cpsc" ? new URLSearchParams({ format: "json", ...(query ? { RecallTitle: query } : { RecallDateStart: "2026-01-01" }) })
        : new URLSearchParams({ search: query ? ["product_description","reason_for_recall","recalling_firm"].map(k => k+":"+term).join(" OR ") : "status:Ongoing", limit: 1 });
      const response = await fetch(api, { signal: controller.signal });
      const data = await response.json();
      let count;
      if (agency === "fda" && response.status === 404 && /no matches found/i.test(data.error?.message)) count = 0;
      else if (!response.ok) throw Error("Agency unavailable");
      else count = agency === "cpsc" && Array.isArray(data) ? data.length : data.meta?.results?.total;
      if (!Number.isInteger(count)) throw Error("Unexpected response");
      if (controller !== this.controller || !this.isConnected) return;
      this.text.textContent = agency.toUpperCase() + (query ? " · " + query : "") + " · " + count + (count === 1 ? " notice" : " notices");
      this.dot.setAttribute("data-ready","");
      this.dispatchEvent(new CustomEvent("agency-status",{ bubbles:true,detail:{agency:agency.toUpperCase(),ok:true} }));
    } catch {
      if (controller !== this.controller || !this.isConnected) return;
      this.text.textContent = agency.toUpperCase() + " lookup unavailable";
      this.dispatchEvent(new CustomEvent("agency-status",{ bubbles:true,detail:{agency:agency.toUpperCase(),ok:false} }));
    } finally { clearTimeout(timer); }
  }
}
if (!customElements.get("recall-badge")) customElements.define("recall-badge", RecallBadge);

