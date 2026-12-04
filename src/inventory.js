/* =========================================================================
 *  inventory.js — slot/stack inventory, crafting, and the grid UI renderer.
 * ========================================================================= */
(function (SW) {
  "use strict";

  function stackSize(id) {
    const el = SW.Items.ELEMENTS[id];
    if (el) return el.stack;
    return 10;                                  /* products stack to 10 */
  }

  function create(size) { return { slots: new Array(size).fill(null), size }; }

  function count(inv, id) {
    let n = 0;
    for (const s of inv.slots) if (s && s.id === id) n += s.qty;
    return n;
  }

  /* returns leftover that didn't fit */
  function add(inv, id, qty) {
    const max = stackSize(id);
    for (const s of inv.slots) {                /* top up existing stacks */
      if (qty <= 0) break;
      if (s && s.id === id && s.qty < max) {
        const take = Math.min(max - s.qty, qty);
        s.qty += take; qty -= take;
      }
    }
    for (let i = 0; i < inv.slots.length && qty > 0; i++) {
      if (!inv.slots[i]) {
        const take = Math.min(max, qty);
        inv.slots[i] = { id, qty: take };
        qty -= take;
      }
    }
    return qty;
  }

  function remove(inv, id, qty) {
    if (count(inv, id) < qty) return false;
    for (let i = inv.slots.length - 1; i >= 0 && qty > 0; i--) {
      const s = inv.slots[i];
      if (s && s.id === id) {
        const take = Math.min(s.qty, qty);
        s.qty -= take; qty -= take;
        if (s.qty <= 0) inv.slots[i] = null;
      }
    }
    return true;
  }

  function canCraft(inv, recipe) {
    for (const id in recipe) if (count(inv, id) < recipe[id]) return false;
    return true;
  }

  function craft(inv, productId) {
    const p = SW.Items.PRODUCTS[productId];
    if (!p || !canCraft(inv, p.recipe)) return false;
    for (const id in p.recipe) remove(inv, id, p.recipe[id]);
    return add(inv, productId, 1) === 0;
  }

  /* ------------------------- grid UI ------------------------------------ */
  function renderGrid(container, inv, opts) {
    opts = opts || {};
    container.innerHTML = "";
    for (let i = 0; i < inv.slots.length; i++) {
      const s = inv.slots[i];
      const cell = document.createElement("div");
      cell.className = "inv-slot" + (s ? " filled" : "");
      if (s) {
        const item = SW.Items.get(s.id);
        cell.innerHTML =
          '<div class="inv-ico" style="background:' + (item ? item.color : "#888") + '"></div>' +
          '<div class="inv-qty">' + s.qty + "</div>" +
          '<div class="inv-name">' + (item ? item.name : s.id) + "</div>";
        cell.title = item ? item.name + " — " + item.desc + " (Value: ₡" + item.value + ")" : s.id;
        if (opts.onClick) cell.onclick = () => opts.onClick(s, i);
      }
      container.appendChild(cell);
    }
  }

  SW.Inventory = { create, add, remove, count, canCraft, craft, renderGrid, stackSize };
})(window.SW = window.SW || {});
