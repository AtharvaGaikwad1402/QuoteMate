import express from "express";
import cors from "cors";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const app = express();
app.use(cors());
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

function calcLandedCost(q) {
  const subtotal = Number(q.unit_price) * Number(q.quantity);
  const taxable = subtotal + Number(q.delivery_charge || 0) + Number(q.other_charges || 0);
  const gst = (taxable * Number(q.gst_percent ?? 18)) / 100;
  return { subtotal, taxable, gst, landed: taxable + gst };
}

function buildServer() {
  const server = new McpServer({ name: "QuoteMate", version: "1.0.0" });

  server.tool(
    "create_rfq",
    "Create a new quotation comparison (RFQ) in QuoteMate",
    {
      title: z.string(),
      item_name: z.string(),
      quantity: z.number(),
      unit: z.string().default("units"),
    },
    async ({ title, item_name, quantity, unit }) => {
      const { data, error } = await supabase
        .from("rfqs")
        .insert({ title, item_name, quantity, unit, status: "comparing" })
        .select()
        .single();
      if (error) return { content: [{ type: "text", text: `Error: ${error.message}` }] };
      return {
        content: [{ type: "text", text: `Created RFQ "${title}". RFQ ID: ${data.id}` }],
      };
    }
  );

  server.tool(
    "add_quote",
    "Add a supplier quotation extracted by Claude into a QuoteMate RFQ",
    {
      rfq_id: z.string(),
      supplier_name: z.string(),
      unit_price: z.number(),
      quantity: z.number(),
      delivery_charge: z.number().default(0),
      other_charges: z.number().default(0),
      gst_percent: z.number().default(18),
      payment_terms: z.string().optional(),
      delivery_timeline: z.string().optional(),
      warranty_conditions: z.string().optional(),
    },
    async (args) => {
      const { data, error } = await supabase
        .from("quotations")
        .insert({ ...args, source: "claude_mcp", is_edited: false })
        .select()
        .single();
      if (error) return { content: [{ type: "text", text: `Error: ${error.message}` }] };

      const cost = calcLandedCost(args);
      return {
        content: [
          {
            type: "text",
            text: `Added ${args.supplier_name}. Landed cost: ₹${cost.landed.toLocaleString("en-IN")}. Quote ID: ${data.id}`,
          },
        ],
      };
    }
  );

  server.tool(
    "get_comparison",
    "Get ranked landed-cost comparison for an RFQ",
    { rfq_id: z.string() },
    async ({ rfq_id }) => {
      const { data, error } = await supabase
        .from("quotations")
        .select("*")
        .eq("rfq_id", rfq_id);
      if (error) return { content: [{ type: "text", text: `Error: ${error.message}` }] };
      if (!data.length) return { content: [{ type: "text", text: "No quotes yet." }] };

      const ranked = data
        .map((q) => ({ ...q, ...calcLandedCost(q) }))
        .sort((a, b) => a.landed - b.landed);

      const summary = ranked
        .map(
          (q, i) =>
            `${i + 1}. ${q.supplier_name} — ₹${q.landed.toLocaleString("en-IN")} (₹${q.unit_price}/unit, Delivery ₹${q.delivery_charge}, GST ${q.gst_percent}%)`
        )
        .join("\n");

      return { content: [{ type: "text", text: summary }] };
    }
  );

  return server;
}

app.all("/mcp", async (req, res) => {
  try {
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP error:", err);
    if (!res.headersSent) res.status(500).json({ error: err.message });
  }
});

app.get("/", (_req, res) => res.send("QuoteMate MCP Server is live!"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`QuoteMate MCP running on port ${PORT}`);
});
