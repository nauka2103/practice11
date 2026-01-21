// server.js
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const app = express();

// ===== Middleware =====
app.use(cors());
app.use(express.json());

// ===== ENV =====
const PORT = process.env.PORT || 3008;
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error("❌ MONGO_URI is not set. Add it to .env (local) or hosting env vars (production).");
  process.exit(1);
}

// ===== MongoDB Connection =====
mongoose
  .connect(MONGO_URI, {
    // options are mostly optional in modern mongoose, but it's ok to be explicit
  })
  .then(() => console.log("✅ MongoDB connected"))
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
    process.exit(1);
  });

// ===== Mongoose Model =====
const itemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, default: 0, min: 0 },
    category: { type: String, default: "general", trim: true },
  },
  { timestamps: true }
);

const Item = mongoose.model("Item", itemSchema);

// ===== Routes =====

// GET /
app.get("/", (req, res) => {
  res.json({
    ok: true,
    message: "API is running",
    endpoints: {
      items: "/api/items",
    },
  });
});

// GET /api/items
app.get("/api/items", async (req, res) => {
  try {
    // optional: filtering & sorting via query params
    // /api/items?category=food&minPrice=10&sort=price,-createdAt
    const { category, minPrice, sort, limit = 50 } = req.query;

    const filter = {};
    if (category) filter.category = category;

    if (minPrice !== undefined) {
      const mp = Number(minPrice);
      if (Number.isNaN(mp)) {
        return res.status(400).json({ ok: false, error: "minPrice must be a number" });
      }
      filter.price = { $gte: mp };
    }

    let query = Item.find(filter);

    if (sort) {
      // sort=price,-createdAt
      const sortObj = {};
      sort.split(",").forEach((field) => {
        const f = field.trim();
        if (!f) return;
        if (f.startsWith("-")) sortObj[f.slice(1)] = -1;
        else sortObj[f] = 1;
      });
      query = query.sort(sortObj);
    } else {
      query = query.sort({ createdAt: -1 });
    }

    const lim = Math.min(Number(limit) || 50, 200);
    const items = await query.limit(lim);

    res.json({ ok: true, count: items.length, items });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// GET /api/items/:id
app.get("/api/items/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ ok: false, error: "Invalid id" });
    }

    const item = await Item.findById(id);

    if (!item) {
      return res.status(404).json({ ok: false, error: "Item not found" });
    }

    res.json({ ok: true, item });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// POST /api/items
app.post("/api/items", async (req, res) => {
  try {
    const { name, price, category } = req.body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ ok: false, error: "name is required" });
    }

    const p = price !== undefined ? Number(price) : 0;
    if (Number.isNaN(p) || p < 0) {
      return res.status(400).json({ ok: false, error: "price must be a non-negative number" });
    }

    const newItem = await Item.create({
      name: name.trim(),
      price: p,
      category: typeof category === "string" && category.trim() ? category.trim() : "general",
    });

    res.status(201).json({ ok: true, item: newItem });
  } catch (err) {
    console.error(err);
    // Mongoose validation
    if (err.name === "ValidationError") {
      return res.status(400).json({ ok: false, error: err.message });
    }
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// PUT /api/items/:id
app.put("/api/items/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ ok: false, error: "Invalid id" });
    }

    const update = {};
    if (req.body.name !== undefined) {
      if (typeof req.body.name !== "string" || !req.body.name.trim()) {
        return res.status(400).json({ ok: false, error: "name must be a non-empty string" });
      }
      update.name = req.body.name.trim();
    }

    if (req.body.price !== undefined) {
      const p = Number(req.body.price);
      if (Number.isNaN(p) || p < 0) {
        return res.status(400).json({ ok: false, error: "price must be a non-negative number" });
      }
      update.price = p;
    }

    if (req.body.category !== undefined) {
      if (typeof req.body.category !== "string") {
        return res.status(400).json({ ok: false, error: "category must be a string" });
      }
      update.category = req.body.category.trim() || "general";
    }

    const item = await Item.findByIdAndUpdate(id, update, {
      new: true,
      runValidators: true,
    });

    if (!item) {
      return res.status(404).json({ ok: false, error: "Item not found" });
    }

    res.json({ ok: true, item });
  } catch (err) {
    console.error(err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ ok: false, error: err.message });
    }
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// DELETE /api/items/:id
app.delete("/api/items/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ ok: false, error: "Invalid id" });
    }

    const deleted = await Item.findByIdAndDelete(id);

    if (!deleted) {
      return res.status(404).json({ ok: false, error: "Item not found" });
    }

    res.json({ ok: true, message: "Item deleted", item: deleted });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: "Server error" });
  }
});

// ===== 404 handler (JSON) =====
app.use((req, res) => {
  res.status(404).json({ ok: false, error: "Route not found" });
});

// ===== Start =====
app.listen(PORT, () => {
  console.log(`🚀 Server listening on port ${PORT}`);
});
