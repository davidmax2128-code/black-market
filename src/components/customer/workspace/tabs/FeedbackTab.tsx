"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import type { RecordValue } from "../workspace-model";
import { Panel, Textarea } from "../shared";

export function Feedback({
  busy,
  runAction,
}: {
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  const [rating, setRating] = useState(5);

  return (
    <Panel title="Share general feedback" className="customer-feedback">
      <form
        className="customer-form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void runAction({
            action: "feedback",
            category: String(form.get("category")),
            rating: Number(form.get("rating")),
            message: String(form.get("message")),
          });
        }}
      >
        <label className="customer-field">
          <span>Category</span>
          <select name="category">
            <option>GENERAL</option>
            <option>PRODUCT</option>
            <option>SUPPORT</option>
            <option>PAYMENTS</option>
          </select>
        </label>
        <fieldset className="customer-expressive-rating">
          <legend>How was your experience?</legend>
          <div>
            {[1, 2, 3, 4, 5].map((score) => (
              <label key={score} title={`${score} out of 5`}>
                <input
                  type="radio"
                  name="rating"
                  value={score}
                  checked={rating === score}
                  onChange={() => setRating(score)}
                  aria-label={`${score} out of 5`}
                />
                <Star aria-hidden="true" />
              </label>
            ))}
          </div>
          <small>{rating} out of 5</small>
        </fieldset>
        <Textarea label="Feedback" name="message" required />
        <button type="submit" disabled={busy} className="customer-primary-button">
          Submit feedback
        </button>
      </form>
    </Panel>
  );
}
