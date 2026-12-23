// Paste your Supabase credentials here (anon public key is safe in frontend)
const SUPABASE_URL = "https://dtqeyjqramqzemcvgwma.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_iZiE01mOZ5ypJX73Pw35Sg_Y9NmZH4X";
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentRfq = null;
let currentQuotes = [];

const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

function calcCost(q) {
  const subtotal = Number(q.unit_price) * Number(q.quantity);
  const taxable = subtotal + Number(q.delivery_charge || 0) + Number(q.other_charges || 0);
  const gst = (taxable * Number(q.gst_percent ?? 18)) / 100;
  return { subtotal, taxable, gst, landed: taxable + gst };
}

async function refreshAll() {
  const { data: rfqs } = await db.from("rfqs").select("*").order("created_at", { ascending: false });
  const select = document.getElementById("rfqSelect");
  select.innerHTML = (rfqs || []).map((r) => `<option value="${r.id}">${r.title}</option>`).join("");
  if (rfqs && rfqs.length) loadQuotes();
}

async function loadQuotes() {
  const rfqId = document.getElementById("rfqSelect").value;
  if (!rfqId) return;

  const { data: rfq } = await db.from("rfqs").select("*").eq("id", rfqId).single();
  const { data: quotes } = await db.from("quotations").select("*").eq("rfq_id", rfqId);

  currentRfq = rfq;
  currentQuotes = (quotes || [])
    .map((q) => ({ ...q, ...calcCost(q) }))
    .sort((a, b) => a.landed - b.landed);

  const badge = document.getElementById("winnerBadge");
  if (currentQuotes.length) {
    const win = currentQuotes[0];
    const max = currentQuotes[currentQuotes.length - 1];
    badge.textContent = `Winner: ${win.supplier_name} (${inr(win.landed)}) • Save ${inr(max.landed - win.landed)}`;
  } else {
    badge.textContent = "No quotes yet — add via Claude MCP";
  }

  document.getElementById("quotesBody").innerHTML = currentQuotes
    .map((q, i) => `
      <tr class="${i === 0 ? "best-row" : ""}">
        <td>
          <strong>${q.supplier_name}</strong> ${i === 0 ? "🏆" : ""}<br>
          <span class="tag-mcp">${q.source}</span>
          ${q.is_edited ? '<span class="tag-missing">Edited</span>' : ""}
        </td>
        <td>${inr(q.unit_price)} × ${q.quantity}</td>
        <td>${inr(q.delivery_charge)}</td>
        <td>${q.gst_percent}%</td>
        <td><strong>${inr(q.landed)}</strong></td>
        <td>
          ${q.payment_terms || '<span class="tag-missing">Missing Payment</span>'}<br>
          ${q.warranty_conditions || '<span class="tag-missing">Missing Warranty</span>'}
        </td>
        <td>
          <button class="btn" onclick="openEdit('${q.id}')">Edit</button>
          <button class="btn btn-primary" onclick="createPO('${q.id}')">Draft PO</button>
        </td>
      </tr>
    `)
    .join("");
}

function openEdit(id) {
  const q = currentQuotes.find((x) => x.id === id);
  document.getElementById("editId").value = q.id;
  document.getElementById("editSupplierTitle").textContent = q.supplier_name;
  document.getElementById("editUnitPrice").value = q.unit_price;
  document.getElementById("editDelivery").value = q.delivery_charge;
  document.getElementById("editOther").value = q.other_charges || 0;
  document.getElementById("editGst").value = q.gst_percent;
  document.getElementById("editPayment").value = q.payment_terms || "";
  document.getElementById("editTimeline").value = q.delivery_timeline || "";
  document.getElementById("editWarranty").value = q.warranty_conditions || "";
  document.getElementById("editModal").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("editModal").classList.add("hidden");
}

async function saveEdit() {
  const id = document.getElementById("editId").value;
  await db.from("quotations").update({
    unit_price: Number(document.getElementById("editUnitPrice").value),
    delivery_charge: Number(document.getElementById("editDelivery").value),
    other_charges: Number(document.getElementById("editOther").value),
    gst_percent: Number(document.getElementById("editGst").value),
    payment_terms: document.getElementById("editPayment").value || null,
    delivery_timeline: document.getElementById("editTimeline").value || null,
    warranty_conditions: document.getElementById("editWarranty").value || null,
    is_edited: true,
  }).eq("id", id);
  closeModal();
  loadQuotes();
}

function createPO(id) {
  const q = currentQuotes.find((x) => x.id === id);
  const poNum = "PO-" + Math.floor(10000 + Math.random() * 90000);
  document.getElementById("poContent").innerHTML = `
    <p><strong>PO Number:</strong> ${poNum}  |  <strong>Date:</strong> ${new Date().toLocaleDateString("en-IN")}</p>
    <p><strong>Supplier:</strong> ${q.supplier_name}</p>
    <p><strong>Item:</strong> ${currentRfq.item_name} (${q.quantity} ${currentRfq.unit})</p>
    <p>Subtotal: ${inr(q.subtotal)} | Delivery: ${inr(q.delivery_charge)} | GST (${q.gst_percent}%): ${inr(q.gst)}</p>
    <h3>Grand Total: ${inr(q.landed)}</h3>
    <p><strong>Payment Terms:</strong> ${q.payment_terms || "To be confirmed"} | <strong>Warranty:</strong> ${q.warranty_conditions || "Standard"}</p>
  `;
  document.getElementById("poSection").classList.remove("hidden");
  document.getElementById("poSection").scrollIntoView({ behavior: "smooth" });
}

refreshAll();