import { mdiChevronDown, mdiChevronUp, mdiDelete } from "@mdi/js";
import { css, html, LitElement, nothing, PropertyValues } from "lit";
import { customElement, property, queryAll, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { DEFAULT_HASS_URL } from "../const";
import { setInstanceUrls } from "../data/instance_info";
import { parseInstanceUrl } from "../data/instance_urls";
import { fireEvent } from "../util/fire_event";
import "./ha-button";
import "./ha-icon-button";
import "./input/ha-input";
import type { HaInput } from "./input/ha-input";

interface UrlRow {
  id: number;
  value: string;
}

@customElement("my-url-input")
export class MyUrlInputMain extends LitElement {
  @property({ attribute: false }) public value: string[] = [];

  @state() private _rows: UrlRow[] = [];

  @state() private _error?: string;

  @queryAll("ha-input") private _inputs!: NodeListOf<HaInput>;

  private _nextId = 0;

  public focus(): void {
    this.updateComplete.then(() => this._inputs[0]?.focus());
  }

  protected willUpdate(changedProps: PropertyValues<this>): void {
    if (changedProps.has("value")) {
      this._rows = (this.value.length ? this.value : [DEFAULT_HASS_URL]).map(
        (value) => this._createRow(value),
      );
    }
  }

  protected render() {
    // A single URL keeps the layout from before multiple instances existed,
    // with the save button next to the input.
    const single = this._rows.length === 1;
    const saveButton = html`
      <ha-button appearance="accent" @click=${this._handleSave}
        >${this.value.length ? "Update" : "Save"}</ha-button
      >
    `;
    return html`
      ${this._error ? html`<p class="error">${this._error}</p>` : nothing}
      <div class="rows">
        ${repeat(
          this._rows,
          (row) => row.id,
          (row, index) => html`
            <div class=${single ? "row single" : "row"}>
              ${
                single
                  ? nothing
                  : html`<div class="move">
                      <ha-icon-button
                        class="up"
                        label="Move instance up"
                        .path=${mdiChevronUp}
                        .disabled=${index === 0}
                        @click=${() => this._moveRow(row, -1)}
                      ></ha-icon-button>
                      <ha-icon-button
                        class="down"
                        label="Move instance down"
                        .path=${mdiChevronDown}
                        .disabled=${index === this._rows.length - 1}
                        @click=${() => this._moveRow(row, 1)}
                      ></ha-icon-button>
                    </div>`
              }
              <ha-input
                label="Home Assistant URL"
                type="url"
                .value=${row.value}
                @input=${(ev: Event) => this._handleInput(ev, row)}
                @keydown=${this._handleInputKeyDown}
              ></ha-input>
              ${
                single
                  ? saveButton
                  : html`<ha-icon-button
                      class="remove"
                      label="Remove instance"
                      .path=${mdiDelete}
                      @click=${() => this._removeRow(row)}
                    ></ha-icon-button>`
              }
            </div>
          `,
        )}
      </div>
      ${
        // First-time visitors get the same page as before multiple instances.
        this.value.length
          ? html`<button type="button" class="link" @click=${this._addRow}>
              + Add another instance
            </button>`
          : nothing
      }
      ${single ? nothing : html`<div class="actions">${saveButton}</div>`}
      <p class="note">
        Note: ${single ? "This URL is" : "These URLs are"} only stored in your
        browser.
      </p>
    `;
  }

  private _createRow(value: string): UrlRow {
    return { id: this._nextId++, value };
  }

  private _handleInput(ev: Event, row: UrlRow) {
    const input = ev.currentTarget as HaInput;
    row.value = input.value || "";
    input.setCustomValidity("");
  }

  private _handleInputKeyDown(ev: KeyboardEvent) {
    if (ev.key === "Enter") {
      this._handleSave();
    }
  }

  private async _moveRow(row: UrlRow, offset: -1 | 1) {
    const oldIndex = this._rows.indexOf(row);
    const newIndex = oldIndex + offset;
    if (newIndex < 0 || newIndex >= this._rows.length) {
      return;
    }
    const rows = [...this._rows];
    rows.splice(newIndex, 0, rows.splice(oldIndex, 1)[0]);
    this._rows = rows;

    // Keep the focus on the moved row. At the top or bottom of the list the
    // button that was used is disabled, so the other one takes the focus.
    await this.updateComplete;
    const atEnd = newIndex === 0 || newIndex === rows.length - 1;
    const direction = offset === -1 ? "up" : "down";
    const other = offset === -1 ? "down" : "up";
    this.renderRoot
      .querySelectorAll<HTMLElement>(".row")
      [newIndex]?.querySelector<HTMLElement>(`.${atEnd ? other : direction}`)
      ?.focus();
  }

  private async _addRow() {
    this._rows = [...this._rows, this._createRow("")];
    await this.updateComplete;
    this._inputs[this._inputs.length - 1].focus();
  }

  private async _removeRow(row: UrlRow) {
    const index = this._rows.indexOf(row);
    this._rows = this._rows.filter((entry) => entry !== row);
    // Keep the focus in the list instead of losing it with the button.
    await this.updateComplete;
    this._inputs[Math.max(index - 1, 0)].focus();
  }

  private _handleSave() {
    this._error = undefined;
    const inputs = Array.from(this._inputs);
    const urls: string[] = [];
    let valid = true;

    // The inputs are rendered in the order of the rows.
    this._rows.forEach((row, index) => {
      const input = inputs[index];
      input.setCustomValidity("");
      // Empty rows are left out.
      const value = (input.value ?? row.value).trim();
      if (value === "") {
        return;
      }
      const result = parseInstanceUrl(value);
      if ("url" in result && !urls.includes(result.url)) {
        urls.push(result.url);
        return;
      }
      input.setCustomValidity(
        "error" in result
          ? result.error
          : "This instance is already in the list.",
      );
      input.reportValidity();
      valid = false;
    });

    if (!valid) {
      return;
    }
    if (!urls.length) {
      urls.push(DEFAULT_HASS_URL);
    }

    try {
      setInstanceUrls(urls);
    } catch (err) {
      this._error = "Failed to store your URL!";
      return;
    }
    fireEvent(this, "value-changed", { value: urls });
  }

  static styles = css`
    :host {
      display: block;
    }
    .row {
      display: flex;
      align-items: flex-start;
      gap: var(--ha-space-2);
    }
    .row.single {
      align-items: center;
    }
    .row + .row {
      margin-top: var(--ha-space-2);
    }
    ha-input {
      flex-grow: 1;
    }
    .move {
      display: flex;
      flex-direction: column;
      color: var(--secondary-text-color);
      /* Two buttons fill the 56px text field, without its hint area below. */
      --ha-icon-button-size: 28px;
      --ha-icon-button-padding-inline: 0;
    }
    .remove {
      color: var(--ha-color-on-danger-quiet);
      margin-top: var(--ha-space-1);
    }
    .link {
      display: inline-block;
      margin-top: var(--ha-space-1);
      padding: 0;
      border: none;
      background: none;
      color: var(--link-text-color, var(--primary-color));
      font: inherit;
      text-align: start;
      text-decoration: underline;
      cursor: pointer;
    }
    .link:focus-visible {
      outline: var(--wa-focus-ring);
      outline-offset: var(--wa-focus-ring-offset);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      margin-top: var(--ha-space-4);
    }
    .note {
      margin: var(--ha-space-4) 0 0;
    }
    .error {
      color: var(--error-color);
      font-weight: bold;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "my-url-input": MyUrlInputMain;
  }
}
