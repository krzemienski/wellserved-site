import { $, initNav } from "./common";
import { publicConfig } from "../../shared/client";

initNav();
void publicConfig().then((cfg) => {
  if (cfg.walletEnabled) $("#wallet-fact")!.innerHTML = "<b>Wallet pass</b> on Apple and Google Wallet";
});
