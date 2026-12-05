import "./style.css";
import { mountDemo } from "./demo-view.js";
import { element } from "./dom.js";
import { mountWhatIf } from "./risk-view.js";
import { mountWallet } from "./wallet-view.js";

import { mountWorkspace } from "./workspace.js";

mountWorkspace();
mountWallet();
mountWhatIf();

try {
  mountDemo();
} catch {
  element("demo").hidden = true;
  element("fixed-context").hidden = true;
  element("demo-error").hidden = false;
}
