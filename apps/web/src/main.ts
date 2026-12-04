import "./style.css";
import { mountDemo } from "./demo-view.js";
import { element } from "./dom.js";
import { mountWallet } from "./wallet-view.js";

mountWallet();

try {
  mountDemo();
} catch {
  element("demo").hidden = true;
  element("fixed-context").hidden = true;
  element("demo-error").hidden = false;
}
