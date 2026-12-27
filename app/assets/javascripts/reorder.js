/**
 * Reorder the day's exercises by dragging names in a short list
 */

export class Reorder {
  constructor() {
    this.button = document.getElementById("reorder");
    this.list = document.getElementById("reorder-list");
    this.container = document.querySelector(".session-exercises");

    this.button.addEventListener("click", () =>
      this.list.hidden ? this.open() : this.finish(),
    );
  }

  open() {
    this.scrollY = window.scrollY;
    this.list.replaceChildren(...this.groupCards().map((g) => this.buildRow(g)));
    this.startOrder = this.slotIds();
    this.toggle(true);
    window.scrollTo(0, 0);
  }

  async finish() {
    const order = this.slotIds();
    if (order.join() !== this.startOrder.join()) {
      this.button.disabled = true;
      try {
        const response = await fetch(`/days/${this.button.dataset.dayId}/order`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slot_ids: order }),
        });
        if (!response.ok) throw new Error(response.statusText);
      } catch (error) {
        console.error("Saving order failed:", error);
        alert("Error saving the order. Try again.");
        return;
      } finally {
        this.button.disabled = false;
      }

      // Move the cards in place, so nothing typed is lost to a reload
      const actions = this.container.querySelector(".session-actions");
      [...this.list.children].forEach((row) => actions.before(...row.cards));
    }

    this.toggle(false);
    window.scrollTo(0, this.scrollY);
  }

  toggle(reordering) {
    this.list.hidden = !reordering;
    this.container.hidden = reordering;
    this.button.textContent = reordering ? "Done" : "Reorder";
  }

  slotIds() {
    return [...this.list.children].flatMap((row) =>
      row.cards.map((card) => parseInt(card.dataset.slotId)),
    );
  }

  /**
   * Heavy and back off cards of one lift move together
   */
  groupCards() {
    const groups = new Map();
    this.container.querySelectorAll(".exercise-card").forEach((card) => {
      const key = card.dataset.lift || card.dataset.slotId;
      groups.set(key, [...(groups.get(key) || []), card]);
    });
    return [...groups.values()];
  }

  buildRow(cards) {
    const names = cards.map(
      (card) =>
        card.querySelector(".exercise-card__title-select").selectedOptions[0].text,
    );
    const qualifiers = cards
      .map((card) => card.querySelector(".exercise-card__title-qualifier"))
      .filter(Boolean)
      .map((el) => el.textContent.replace(/[()]/g, ""));

    const row = document.createElement("li");
    row.className = "reorder-row card";
    row.cards = cards;

    const label = document.createElement("span");
    label.textContent = [...new Set(names)].join(" / ");
    if (qualifiers.length > 0) {
      const small = document.createElement("small");
      small.textContent = qualifiers.join(" + ");
      label.append(small);
    }

    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "reorder-row__handle";
    handle.textContent = "≡";
    handle.setAttribute("aria-label", `Move ${label.firstChild.textContent}`);
    this.setupHandle(handle, row);

    row.append(label, handle);
    return row;
  }

  setupHandle(handle, row) {
    const middle = (el) => {
      const rect = el.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };

    // Rows move around the dragged one, which stays put so the drag is not cut off
    const drag = (event) => {
      while (
        row.nextElementSibling &&
        event.clientY > middle(row.nextElementSibling)
      ) {
        row.before(row.nextElementSibling);
      }
      while (
        row.previousElementSibling &&
        event.clientY < middle(row.previousElementSibling)
      ) {
        row.after(row.previousElementSibling);
      }
    };

    handle.addEventListener("pointerdown", (event) => {
      handle.setPointerCapture(event.pointerId);
      row.classList.add("reorder-row--dragging");
      handle.addEventListener("pointermove", drag);
    });
    handle.addEventListener("lostpointercapture", () => {
      row.classList.remove("reorder-row--dragging");
      handle.removeEventListener("pointermove", drag);
    });

    handle.addEventListener("keydown", (event) => {
      if (event.key === "ArrowUp" && row.previousElementSibling) {
        row.after(row.previousElementSibling);
      } else if (event.key === "ArrowDown" && row.nextElementSibling) {
        row.before(row.nextElementSibling);
      } else {
        return;
      }
      event.preventDefault();
    });
  }
}
