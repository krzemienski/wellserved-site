import { $, initNav } from "./common";
import { publicConfig } from "../../shared/client";
import { html, render } from "../../shared/html";

initNav();
void publicConfig().then((cfg) => {
  if (cfg.walletEnabled) render($("#wallet-fact")!, html`<b>Wallet pass</b> on Apple and Google Wallet`);
});
