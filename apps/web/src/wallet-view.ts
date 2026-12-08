import {
  readPhoenixBtcMarginBaseline,
  type PhoenixBtcTraderObservation,
} from "@marginbreak/sdk";
import { descriptionList, element, setText } from "./dom.js";
import { fixed, lotCount, quote } from "./format.js";
import { canCheckNumerical, lookupNotice, observeWallet } from "./lookup.js";
import { publicRead } from "./public-read.js";
import { renderDecision, reportedUsdc, stressPlan } from "./risk-view.js";

export function mountWallet() {
  const form = element<HTMLFormElement>("wallet-form");
  const address = element<HTMLInputElement>("authority");
  const lookup = element<HTMLButtonElement>("lookup-button");
  const check = element<HTMLFormElement>("account-check");
  const checkFields = element<HTMLFieldSetElement>("account-fields");
  const decision = element("account-decision");
  const observation = element("observation");
  const risk = element("risk-fields");
  const prepareCopy = element<HTMLButtonElement>("prepare-copy");
  const copy = element<HTMLButtonElement>("copy-observation");
  const copyConfirm = element("copy-confirm");
  let snapshot: PhoenixBtcTraderObservation | undefined;
  let revision = 0;

  function closeCopy(focus = false) {
    copyConfirm.hidden = true;
    prepareCopy.setAttribute("aria-expanded", "false");
    if (focus) prepareCopy.focus();
  }

  function clearDecision() {
    risk.hidden = true;
    risk.replaceChildren();
    decision.hidden = true;
    decision
      .querySelectorAll(
        "dl, .stress-status, .decision-label, .decision-value, .stress-plot",
      )
      .forEach((group) => group.replaceChildren());
  }

  function reset() {
    revision += 1;
    snapshot = undefined;
    observation.hidden = true;
    clearDecision();
    element("observed-fields").replaceChildren();
    element("observed-risk-fields").replaceChildren();
    setText("observed-address", "");
    setText("observation-source", "");
    setText("copy-status", "");
    setText("lookup-status", "");
    setText("eligibility-status", "");
    closeCopy();
    address.removeAttribute("aria-invalid");
    lookup.disabled = false;
    lookup.textContent = "Look up address";
    check.reset();
    checkFields.disabled = false;
    form.removeAttribute("aria-busy");
  }

  address.addEventListener("input", reset);
  element("clear-observation").addEventListener("click", () => {
    address.value = "";
    reset();
    address.focus();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    reset();
    const current = revision;
    if (address.value.trim()) {
      lookup.disabled = true;
      lookup.textContent = "Reading…";
      form.setAttribute("aria-busy", "true");
      setText("lookup-status", "Reading public Phoenix state…");
    }

    const outcome = await observeWallet(address.value, () => navigator.onLine);
    if (current !== revision) return;
    lookup.disabled = false;
    lookup.textContent = "Look up address";
    form.removeAttribute("aria-busy");

    if (outcome.kind === "error") {
      const { title, detail, invalid } = outcome.notice;
      setText("lookup-status", title + ". " + detail);
      if (invalid) {
        address.setAttribute("aria-invalid", "true");
        address.focus();
      }
      return;
    }

    snapshot = outcome.snapshot;
    const { account, authority, evidence } = snapshot;
    const key = authority.slice(0, 7) + "…" + authority.slice(-6);
    setText("lookup-status", "Phoenix observation received.");
    setText("observed-address", key);
    descriptionList(element("observed-fields"), [
      ["BTC position", lotCount(account.position.baseLots) + " BTC base lots"],
      [
        "USDC balance",
        fixed(account.usdc.value, account.usdc.decimals) + " USDC",
      ],
      [
        "SOL balance",
        fixed(account.sol.value, account.sol.decimals, 2) + " SOL",
      ],
      ["Trader slot", lotCount(evidence.trader.slot)],
      [
        "Client read at (UTC)",
        new Date(evidence.trader.readAtMs).toISOString(),
      ],
      ["Processed slot reference", lotCount(evidence.reference.slot)],
    ]);
    descriptionList(element("observed-risk-fields"), [
      [
        "Effective collateral",
        reportedUsdc(account.phoenixMargin.effectiveCollateral),
      ],
      [
        "Maintenance margin",
        reportedUsdc(account.phoenixMargin.maintenanceMargin),
      ],
      ["Unrealized PnL", reportedUsdc(account.phoenixMargin.unrealizedPnl)],
      ["Reported risk state", account.phoenixMargin.riskState],
    ]);
    setText(
      "observation-source",
      "Phoenix trader snapshot · independent PublicNode slot reference · cross subaccount 0",
    );
    const eligibleToCheck = canCheckNumerical(snapshot);
    check.hidden = !eligibleToCheck;
    setText(
      "eligibility-status",
      eligibleToCheck
        ? "Account stress requires a fresh SDK eligibility check."
        : "Numerical baseline unavailable. Live funded SOL remains gated.",
    );
    observation.hidden = false;
  });

  check.addEventListener("input", () => {
    clearDecision();
    setText(
      "eligibility-status",
      "Inputs changed. Run account stress to check fresh evidence.",
    );
  });
  check.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!snapshot || !canCheckNumerical(snapshot)) return;
    const current = revision;
    const authority = snapshot.authority;
    clearDecision();
    let plan: ReturnType<typeof stressPlan>;
    try {
      plan = stressPlan(new FormData(check));
    } catch (error) {
      setText(
        "eligibility-status",
        error instanceof Error ? error.message : "Invalid scenario inputs.",
      );
      return;
    }
    checkFields.disabled = true;
    setText(
      "eligibility-status",
      "Checking fresh trader, order and price evidence…",
    );
    try {
      const baseline = await readPhoenixBtcMarginBaseline(authority, {
        fetch: publicRead,
      });
      if (current !== revision) return;
      renderDecision(decision, { kind: "checked-baseline", baseline }, plan);
      descriptionList(risk, [
        [
          "Effective collateral",
          quote(baseline.margin.effectiveCollateralQuoteLots) + " USDC",
        ],
        [
          "Maintenance margin",
          quote(baseline.margin.maintenanceMarginQuoteLots) + " USDC",
        ],
        [
          "Maintenance cushion",
          quote(baseline.margin.maintenanceBufferQuoteLots, true) + " USDC",
        ],
      ]);
      risk.hidden = false;
      setText(
        "eligibility-status",
        "SDK-checked baseline · ordered best effort · trader slot " +
          lotCount(baseline.evidence.trader.slot) +
          ". Values are USDC quote lots scaled to six decimals.",
      );
    } catch (error) {
      if (current !== revision) return;
      clearDecision();
      const notice = lookupNotice(error, navigator.onLine);
      setText(
        "eligibility-status",
        "Account stress unavailable. " + notice.title + ". " + notice.detail,
      );
    } finally {
      if (current === revision) checkFields.disabled = false;
    }
  });

  prepareCopy.addEventListener("click", () => {
    if (!snapshot) return;
    setText("copy-status", "");
    copyConfirm.hidden = false;
    prepareCopy.setAttribute("aria-expanded", "true");
    copy.focus();
  });
  element("cancel-copy").addEventListener("click", () => closeCopy(true));
  copyConfirm.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeCopy(true);
  });
  copy.addEventListener("click", async () => {
    if (!snapshot || copyConfirm.hidden) return;
    const current = revision;
    const position = lotCount(snapshot.account.position.baseLots);
    const text =
      snapshot.authority +
      "\nBTC position: " +
      position +
      " BTC base lots\nPhoenix trader slot: " +
      snapshot.evidence.trader.slot;
    closeCopy(true);
    try {
      await navigator.clipboard.writeText(text);
      if (current === revision)
        setText("copy-status", "Address and position copied.");
    } catch {
      if (current === revision)
        setText(
          "copy-status",
          "Clipboard access is unavailable in this browser.",
        );
    }
  });
}
