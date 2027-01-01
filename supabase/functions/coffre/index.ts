// COFFRE CRYPTO OVOFA — une adresse par joueur (TRON + EVM tirées de la même clé),
// vérification automatique sur la blockchain, crédit unique par transaction,
// balayage vers les portefeuilles du propriétaire avec un réservoir de frais.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { secp256k1 } from "npm:@noble/curves@1.9.7/secp256k1";
import { keccak_256 } from "npm:@noble/hashes@1.8.0/sha3";
import { sha256 } from "npm:@noble/hashes@1.8.0/sha256";
import { createPublicClient, createWalletClient, http, fallback, getAddress, parseAbi, formatUnits, parseUnits } from "npm:viem@2.38.0";
import { privateKeyToAccount } from "npm:viem@2.38.0/accounts";
import { bsc, mainnet, polygon } from "npm:viem@2.38.0/chains";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-region, x-cron", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

/* ---------- réseaux ---------- */
const TGS = ["https://tron-rpc.publicnode.com", "https://api.trongrid.io"];
const USDT_TRON = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
type Evm = { chain: any; rpc: string[]; native: string; px: string; tokens: Record<string, [`0x${string}`, number, string?]> };
const EVM: Record<string, Evm> = {
  bsc: { chain: bsc, rpc: ["https://bsc-dataseed.binance.org", "https://bsc-rpc.publicnode.com"], native: "bnb", px: "BNBUSDT",
    tokens: { usdt_bep20: ["0x55d398326f99059fF775485246999027B3197955", 18], usdc_bep20: ["0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", 18], btcb: ["0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c", 18, "BTCUSDT"], eth_bep20: ["0x2170Ed0880ac9A755fd29B2688956BD959F933F8", 18, "ETHUSDT"], xrp_bep20: ["0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE", 18, "XRPUSDT"], doge_bep20: ["0xbA2aE424d960c26247Dd6c32edC70B295c744C43", 8, "DOGEUSDT"], ada_bep20: ["0x3EE2200Efb3400fAbB9AacF31297cBdD1d435D47", 18, "ADAUSDT"], ltc_bep20: ["0x4338665CBB7B2485A8855A139b75D5e34AB0DB94", 18, "LTCUSDT"], dot_bep20: ["0x7083609fCE4d1d8Dc0C979AAb8c869Ea2C873402", 18, "DOTUSDT"], link_bep20: ["0xF8A0BF9cF54Bb92F17374d9e9A321E6a111a51bD", 18, "LINKUSDT"], shib_bep20: ["0x2859e4544C4bB03966803b044A93563Bd2D0DD4D", 18, "SHIBUSDT"], trx_bep20: ["0xCE7de646e7208a4Ef112cb6ed5038FA6cC6b12e3", 6, "TRXUSDT"], avax_bep20: ["0x1CE0c2827e2eF14D5C4f29a091d735A204794041", 18, "AVAXUSDT"], sol_bep20: ["0x570A5D26f7765Ecb712C0924E4De545B89fD43dF", 18, "SOLUSDT"], ton_bep20: ["0x76A797A59Ba2C17726896976B7B3747BfD1d220f", 9, "TONUSDT"], dai_bep20: ["0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3", 18], fdusd_bep20: ["0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409", 18], pepe_bep20: ["0x25d887Ce7a35172C62FeBFD67a1856F20FaEbB00", 18, "PEPEUSDT"], bch_bep20: ["0x8fF795a6F4D97E7887C79beA79aba5cc76444aDf", 18, "BCHUSDT"], uni_bep20: ["0xBf5140A22578168FD562DCcF235E5D43A02ce9B1", 18, "UNIUSDT"], atom_bep20: ["0x0Eb3a705fc54725037CC9e008bDede697f62F335", 18, "ATOMUSDT"], fil_bep20: ["0x0D8Ce2A99Bb6e3B7Db580eD848240e4a0F9aE153", 18, "FILUSDT"], near_bep20: ["0x1Fa4a73a3F0133f0025378af00236f3aBDEE5D63", 18, "NEARUSDT"] } },
  eth: { chain: mainnet, rpc: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"], native: "eth", px: "ETHUSDT",
    tokens: { usdt_erc20: ["0xdAC17F958D2ee523a2206206994597C13D831ec7", 6], usdc_erc20: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 6] } },
  polygon: { chain: polygon, rpc: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"], native: "pol", px: "POLUSDT",
    tokens: { usdt_pol: ["0xc2132D05D31c914a87C6611C10748AEb04B58e8F", 6], usdc_pol: ["0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", 6] } },
};
const ERC20 = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"]);
const pub: Record<string, any> = {};
const tp = (n: string) => fallback(EVM[n].rpc.map((u) => http(u, { timeout: 12000, retryCount: 1 })));
const pc = (n: string) => pub[n] ??= createPublicClient({ chain: EVM[n].chain, transport: tp(n) });
const DEF_TH: Record<string, number> = { tron: 20, bsc: 20, polygon: 20, eth: 100 };

/* ---------- utilitaires ---------- */
const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (h: string) => Uint8Array.from((h.replace(/^0x/, "").match(/../g) ?? []).map((x) => parseInt(x, 16)));
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const A58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58check(p: Uint8Array) {
  const d = new Uint8Array([...p, ...sha256(sha256(p)).slice(0, 4)]);
  let n = BigInt("0x" + hex(d)), s = "";
  while (n > 0n) { s = A58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of d) { if (b === 0) s = "1" + s; else break; }
  return s;
}
function unb58(s: string) {
  let n = 0n; for (const c of s) { const i = A58.indexOf(c); if (i < 0) throw new Error("b58"); n = n * 58n + BigInt(i); }
  let h = n.toString(16); if (h.length % 2) h = "0" + h;
  const d = unhex(h), body = d.slice(0, -4);
  if (hex(sha256(sha256(body)).slice(0, 4)) !== hex(d.slice(-4))) throw new Error("checksum");
  return body;
}
function addrs(priv: Uint8Array) {
  const h = keccak_256(secp256k1.getPublicKey(priv, false).slice(1)).slice(-20);
  return { tron: b58check(new Uint8Array([0x41, ...h])), evm: getAddress("0x" + hex(h)) };
}
const isTron = (a: string) => { try { const b = unb58(a); return b.length === 21 && b[0] === 0x41; } catch { return false; } };
const isEvm = (a: string) => /^0x[0-9a-fA-F]{40}$/.test(a);

/* ---------- chiffrement des clés (AES-256-GCM, clé maîtresse hors du code) ---------- */
let MK: CryptoKey | null = null;
async function mk() {
  if (MK) return MK;
  const raw = unb64(env("COFFRE_MASTER_KEY"));
  if (raw.length !== 32) throw new Error("COFFRE_MASTER_KEY manquante");
  return (MK = await crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]));
}
async function enc(priv: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await mk(), priv as BufferSource));
  return b64(new Uint8Array([...iv, ...ct]));
}
async function dec(s: string) {
  const d = unb64(s);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: d.slice(0, 12) }, await mk(), d.slice(12) as BufferSource));
}
async function newKey(user: string | null, role = "user") {
  for (let i = 0; i < 3; i++) {
    const priv = secp256k1.utils.randomPrivateKey(), a = addrs(priv), e = await enc(priv);
    const back = addrs(await dec(e)); // relecture : jamais utilisée si elle ne redonne pas la même adresse
    if (back.tron !== a.tron || back.evm !== a.evm) continue;
    const { data, error } = await db.from("coffre_keys").insert({ user_id: user, role, tron: a.tron, evm: a.evm, enc: e }).select().single();
    if (!error) return data;
    if (user) { const { data: ex } = await db.from("coffre_keys").select("*").eq("user_id", user).maybeSingle(); if (ex) return ex; }
  }
  throw new Error("création de clé impossible");
}
async function keyFor(user: string) {
  const { data } = await db.from("coffre_keys").select("*").eq("user_id", user).maybeSingle();
  return data ?? await newKey(user);
}
async function reservoir() {
  const { data } = await db.from("coffre_keys").select("*").eq("role", "reservoir").maybeSingle();
  return data ?? await newKey(null, "reservoir");
}
async function cfg() {
  const { data } = await db.from("coffre_cfg").select("k,v").in("k", ["owner_tron", "owner_evm", "th"]);
  const c: any = {}; (data ?? []).forEach((r: any) => (c[r.k] = r.v));
  return { owner_tron: c.owner_tron ?? "", owner_evm: c.owner_evm ?? "", th: { ...DEF_TH, ...(c.th ?? {}) } };
}
const log = (kind: string, asset: string | null, amount: number | null, tx: string | null, info = "") =>
  db.from("coffre_log").insert({ kind, asset, amount, tx, info: info.slice(0, 500) }).then(() => {}, () => {});
const PX: Record<string, [number, number]> = {};
async function price(sym: string) {
  const c = PX[sym]; if (c && c[1] > Date.now() - 60000) return c[0];
  const r = await fetch(`https://data-api.binance.vision/api/v3/ticker/price?symbol=${sym}`).then((r) => r.json());
  const p = +r.price; if (!(p > 0)) throw new Error("prix " + sym); PX[sym] = [p, Date.now()]; return p;
}

/* ---------- TRON ---------- */
async function tg(path: string, body?: unknown) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (env("TRONGRID_KEY")) h["TRON-PRO-API-KEY"] = env("TRONGRID_KEY");
  let last = "";
  for (const base of TGS) {
    try {
      const r = await fetch(base + path, body === undefined ? { headers: h } : { method: "POST", headers: h, body: JSON.stringify(body) });
      if (r.ok) return r.json();
      last = `${base} ${r.status}`;
    } catch (e) { last = `${base} ${(e as Error).message}`; }
  }
  throw new Error("tron " + last);
}
const pad32 = (h: string) => h.padStart(64, "0");
async function tronUsdt(a: string) {
  const r = await tg("/wallet/triggerconstantcontract", { owner_address: a, contract_address: USDT_TRON, function_selector: "balanceOf(address)", parameter: pad32(hex(unb58(a).slice(1))), visible: true });
  return Number(BigInt("0x" + (r.constant_result?.[0] || "0"))) / 1e6;
}
async function tronTrx(a: string) {
  const r = await tg("/wallet/getaccount", { address: a, visible: true });
  return (r.balance ?? 0) / 1e6;
}
async function tronSign(tx: any, priv: Uint8Array) {
  const sig = secp256k1.sign(unhex(tx.txID), priv, { lowS: true });
  tx.signature = [hex(sig.toCompactRawBytes()) + (sig.recovery + 27).toString(16)];
  const r = await tg("/wallet/broadcasttransaction", tx);
  if (!r.result) throw new Error("broadcast " + (r.code || "") + " " + (r.message ? new TextDecoder().decode(unhex(r.message)) : ""));
  return tx.txID as string;
}
async function tronSendTrx(priv: Uint8Array, from: string, to: string, sun: number) {
  const tx = await tg("/wallet/createtransaction", { owner_address: from, to_address: to, amount: Math.floor(sun), visible: true });
  if (!tx.txID) throw new Error("createtransaction " + JSON.stringify(tx).slice(0, 200));
  return tronSign(tx, priv);
}
const usdtParam = (to: string, units: bigint) => pad32(hex(unb58(to).slice(1))) + pad32(units.toString(16));
async function tronUsdtCost(from: string, to: string, units: bigint) {
  const [est, cp] = await Promise.all([
    tg("/wallet/triggerconstantcontract", { owner_address: from, contract_address: USDT_TRON, function_selector: "transfer(address,uint256)", parameter: usdtParam(to, units), visible: true }),
    tg("/wallet/getchainparameters"),
  ]);
  const fee = (cp.chainParameter ?? []).find((x: any) => x.key === "getEnergyFee")?.value ?? 210;
  const energy = est.energy_used || 65000;
  return Math.ceil(energy * fee * 1.2 + 400_000); // énergie + bande passante, en sun
}
async function tronSendUsdt(priv: Uint8Array, from: string, to: string, units: bigint, feeLimit: number) {
  const r = await tg("/wallet/triggersmartcontract", { owner_address: from, contract_address: USDT_TRON, function_selector: "transfer(address,uint256)", parameter: usdtParam(to, units), fee_limit: Math.min(100_000_000, Math.ceil(feeLimit)), call_value: 0, visible: true });
  if (!r.transaction?.txID) throw new Error("trigger " + JSON.stringify(r).slice(0, 200));
  return tronSign(r.transaction, priv);
}

/* ---------- scan d'une adresse ---------- */
async function setAsset(key: any, asset: string, held: number, usd: number, extra: Record<string, unknown> = {}) {
  const { data: cur } = await db.from("coffre_assets").select("held_since").eq("key_id", key.id).eq("asset", asset).maybeSingle();
  await db.from("coffre_assets").upsert({ key_id: key.id, asset, held, held_usd: usd, held_since: held > 0 ? (cur?.held_since ?? new Date().toISOString()) : null, ...extra });
}
async function scanTron(key: any) {
  // même principe que EVM : on compare le solde au solde déjà compté (l'essence du réservoir est ajoutée au compté)
  const { data: rows } = await db.from("coffre_assets").select("asset,base").eq("key_id", key.id).in("asset", ["usdt_trc20", "trx"]);
  const base: Record<string, number> = {}; (rows ?? []).forEach((r: any) => (base[r.asset] = +r.base));
  const items: [string, number, number][] = [["usdt_trc20", await tronUsdt(key.tron), 1], ["trx", await tronTrx(key.tron), await price("TRXUSDT")]];
  for (const [asset, bal, px] of items) {
    const b0 = base[asset] ?? 0, delta = bal - b0;
    if (delta * px >= 1) {
      if (await rpc("coffre_credit", { p_key: key.id, p_asset: asset, p_tx: `tron:${key.tron}:${asset}:${b0}>${bal}`, p_amount: delta, p_usd: +(delta * px).toFixed(2) })) await log("credit", asset, delta, null, key.tron);
    }
    await setAsset(key, asset, bal, bal * px, { base: delta * px >= 1 || delta < 0 ? bal : b0 });
  }
}
async function scanEvm(key: any, net: string) {
  const E = EVM[net], c = pc(net);
  const { data: rows } = await db.from("coffre_assets").select("asset,base").eq("key_id", key.id);
  const base: Record<string, number> = {}; (rows ?? []).forEach((r: any) => (base[r.asset] = +r.base));
  const items: [string, number, number][] = []; // asset, solde, prix
  const TL = Object.entries(E.tokens);
  const bals = await c.multicall({ allowFailure: true, contracts: TL.map(([, [tok]]) => ({ address: tok, abi: ERC20, functionName: "balanceOf", args: [key.evm] })) });
  for (let i = 0; i < TL.length; i++) {
    const [asset, [, d, sym]] = TL[i], r: any = bals[i];
    if (r.status !== "success") continue; // lecture ratée : on ne touche pas au compté
    const b = Number(formatUnits(r.result as bigint, d));
    if (b === 0 && !(asset in base)) continue;
    items.push([asset, b, sym ? await price(sym) : 1]);
  }
  items.push([E.native, Number(formatUnits(await c.getBalance({ address: key.evm }), 18)), await price(E.px)]);
  for (const [asset, bal, px] of items) {
    const b0 = base[asset] ?? 0, delta = bal - b0;
    if (delta * px >= 1) {
      const tx = `${net}:${key.evm}:${asset}:${b0}>${bal}`;
      if (await rpc("coffre_credit", { p_key: key.id, p_asset: asset, p_tx: tx, p_amount: delta, p_usd: +(delta * px).toFixed(2) })) await log("credit", asset, delta, null, key.evm);
    }
    await setAsset(key, asset, bal, bal * px, { base: delta * px >= 1 || delta < 0 ? bal : b0 });
  }
}
async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn, args); if (error) throw new Error(fn + ": " + error.message); return data;
}
async function scanKey(key: any, resv: any) {
  const errs: string[] = [];
  try { await scanTron(key); } catch (e) { errs.push("tron " + (e as Error).message); }
  for (const n of Object.keys(EVM)) { try { await scanEvm(key, n); } catch (e) { errs.push(n + " " + (e as Error).message); } }
  const age = Date.now() - new Date(key.opened_at ?? key.created_at).getTime(), H = 3600e3;
  const next = age < 2 * H ? 30e3 : age < 48 * H ? 5 * 60e3 : age < 30 * 24 * H ? H : 24 * H;
  await db.from("coffre_keys").update({ next_scan: new Date(Date.now() + next).toISOString() }).eq("id", key.id);
  if (errs.length) await log("scan_err", null, null, null, key.tron + " " + errs.join(" | "));
}

/* ---------- balayage ---------- */
async function sweepKey(key: any, resv: any, c: any, force = false) {
  const { data: A } = await db.from("coffre_assets").select("*").eq("key_id", key.id).gt("held", 0);
  if (!A?.length) return;
  const due = (net: string, rows: any[]) => {
    const usd = rows.reduce((s, r) => s + +r.held_usd, 0);
    const old = rows.some((r) => r.held_since && Date.now() - new Date(r.held_since).getTime() > 24 * 3600e3);
    return usd >= 1 && (force || usd >= c.th[net] || old);
  };
  const priv = await dec(key.enc);
  // TRON
  const tr = A.filter((r: any) => r.asset === "usdt_trc20" || r.asset === "trx");
  if (c.owner_tron && due("tron", tr)) {
    const u = tr.find((r: any) => r.asset === "usdt_trc20");
    if (u && +u.held >= 1) {
      const units = BigInt(Math.floor(+u.held * 1e6)), need = await tronUsdtCost(key.tron, c.owner_tron, units), have = (await tronTrx(key.tron)) * 1e6;
      if (have < need) {
        const rp = await dec(resv.enc), gas = need - have + 1_200_000; // + activation éventuelle
        if ((await tronTrx(resv.tron)) * 1e6 < gas + 1_000_000) { await log("reservoir_vide", "trx", gas / 1e6, null, "réservoir TRX à recharger"); }
        else {
          const id = await tronSendTrx(rp, resv.tron, key.tron, gas);
          for (let i = 0; i < 8; i++) { await new Promise((r) => setTimeout(r, 3000)); if ((await tronTrx(key.tron)) * 1e6 >= have + gas - 1) break; }
          const now = await tronTrx(key.tron);
          if (now * 1e6 >= have + gas - 1) await db.from("coffre_assets").upsert({ key_id: key.id, asset: "trx", base: now, held: now });
          await log("gas", "trx", gas / 1e6, id, key.tron);
        }
      } else {
        const id = await tronSendUsdt(priv, key.tron, c.owner_tron, units, need * 1.5);
        await log("sweep", "usdt_trc20", Number(units) / 1e6, id, key.tron + " > " + c.owner_tron);
        await setAsset(key, "usdt_trc20", 0, 0, { base: 0 });
        await new Promise((r) => setTimeout(r, 6000));
        const left = await tronTrx(key.tron); await db.from("coffre_assets").upsert({ key_id: key.id, asset: "trx", base: left, held: left });
      }
    } else {
      const t = tr.find((r: any) => r.asset === "trx"), bal = (await tronTrx(key.tron)) * 1e6;
      if (t && bal > 1_500_000) { const id = await tronSendTrx(priv, key.tron, c.owner_tron, bal - 1_100_000); await log("sweep", "trx", (bal - 1_100_000) / 1e6, id, key.tron); await setAsset(key, "trx", 1.1, 0, { base: 1.1 }); }
    }
  }
  // EVM
  if (!c.owner_evm) return;
  for (const [net, E] of Object.entries(EVM)) {
    const rows = A.filter((r: any) => r.asset in E.tokens || r.asset === E.native);
    if (!rows.length || !due(net, rows)) continue;
    const cl = pc(net), acct = privateKeyToAccount(("0x" + hex(priv)) as `0x${string}`);
    const w = createWalletClient({ account: acct, chain: E.chain, transport: tp(net) });
    const gp = (await cl.getGasPrice()) * 12n / 10n;
    const tok = rows.find((r: any) => r.asset in E.tokens && +r.held > 0);
    if (tok) {
      const [addr, d] = E.tokens[tok.asset];
      const units = await cl.readContract({ address: addr, abi: ERC20, functionName: "balanceOf", args: [key.evm] }) as bigint;
      if (units === 0n) { await setAsset(key, tok.asset, 0, 0, { base: 0 }); continue; }
      const gl = 90_000n, need = gl * gp, have = await cl.getBalance({ address: key.evm });
      if (have < need) {
        const ra = privateKeyToAccount(("0x" + hex(await dec(resv.enc))) as `0x${string}`);
        const rw = createWalletClient({ account: ra, chain: E.chain, transport: tp(net) });
        const gas = need - have + 21_000n * gp;
        if ((await cl.getBalance({ address: resv.evm })) < gas + 21_000n * gp) { await log("reservoir_vide", E.native, Number(formatUnits(gas, 18)), null, net); continue; }
        const h = await rw.sendTransaction({ chain: E.chain, to: key.evm, value: gas, gasPrice: gp });
        await cl.waitForTransactionReceipt({ hash: h, timeout: 90_000 });
        const { data: nb } = await db.from("coffre_assets").select("base").eq("key_id", key.id).eq("asset", E.native).maybeSingle();
        await db.from("coffre_assets").upsert({ key_id: key.id, asset: E.native, base: (+(nb?.base ?? 0)) + Number(formatUnits(gas, 18)) });
        await log("gas", E.native, Number(formatUnits(gas, 18)), h, key.evm);
        continue; // le transfert se fera à la ronde suivante
      }
      const h = await w.writeContract({ address: addr, abi: ERC20, functionName: "transfer", args: [getAddress(c.owner_evm), units], gas: gl, gasPrice: gp, chain: E.chain });
      const rc = await cl.waitForTransactionReceipt({ hash: h, timeout: 90_000 });
      if (rc.status === "success") {
        await log("sweep", tok.asset, Number(formatUnits(units, d)), h, key.evm + " > " + c.owner_evm);
        await setAsset(key, tok.asset, 0, 0, { base: 0 });
      }
      const nat = Number(formatUnits(await cl.getBalance({ address: key.evm }), 18));
      await db.from("coffre_assets").upsert({ key_id: key.id, asset: E.native, base: nat, held: nat });
    } else {
      const bal = await cl.getBalance({ address: key.evm }), fee = 21_000n * gp;
      if (bal > fee * 2n) {
        const h = await w.sendTransaction({ chain: E.chain, to: getAddress(c.owner_evm), value: bal - fee, gas: 21_000n, gasPrice: gp });
        await cl.waitForTransactionReceipt({ hash: h, timeout: 90_000 });
        await log("sweep", E.native, Number(formatUnits(bal - fee, 18)), h, key.evm);
        await setAsset(key, E.native, 0, 0, { base: 0 });
      }
    }
  }
}

/* ---------- ronde (planificateur, chaque minute) ---------- */
async function tick(force = false) {
  if (!(await rpc("coffre_lock", { p_secs: 140 }))) return { busy: true };
  const t0 = Date.now(), done = { scanned: 0, swept: 0 };
  try {
    const resv = await reservoir(), c = await cfg();
    const { data: due } = await db.from("coffre_keys").select("*").eq("role", "user").not("next_scan", "is", null).lte("next_scan", new Date().toISOString()).order("next_scan").limit(30);
    for (const k of due ?? []) { if (Date.now() - t0 > 70e3) break; await scanKey(k, resv); done.scanned++; }
    const { data: held } = await db.from("coffre_assets").select("key_id").gt("held_usd", 1).limit(200);
    const ids = [...new Set((held ?? []).map((r: any) => r.key_id))];
    for (const id of ids) {
      if (Date.now() - t0 > 110e3) break;
      const { data: k } = await db.from("coffre_keys").select("*").eq("id", id).single();
      if (!k || k.role !== "user") continue;
      try { await sweepKey(k, resv, c, force); done.swept++; } catch (e) { await log("sweep_err", null, null, null, k.tron + " " + (e as Error).message); }
    }
  } finally { await rpc("coffre_unlock", {}); }
  return done;
}

/* ---------- copie de secours (mot de passe : PBKDF2 200 000 tours + AES-256-GCM) ---------- */
async function backup(pass: string) {
  const { data } = await db.from("coffre_keys").select("user_id,role,tron,evm,enc");
  const items = [];
  for (const k of data ?? []) items.push({ user_id: k.user_id, role: k.role, tron: k.tron, evm: k.evm, priv: hex(await dec(k.enc)) });
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 200000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify({ v: 1, at: new Date().toISOString(), items }))));
  return { v: 1, kdf: "PBKDF2-SHA256-200000", salt: b64(salt), iv: b64(iv), data: b64(ct), count: items.length };
}

/* ---------- entrée ---------- */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const a = body.a as string;
    if (a === "tick") {
      if (!env("COFFRE_CRON") || req.headers.get("x-cron") !== env("COFFRE_CRON")) return out({ error: "forbidden" }, 403);
      return out(await tick());
    }
    const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { data: { user } } = await db.auth.getUser(jwt);
    if (!user) return out({ error: "auth" }, 401);

    if (a === "open") { // écran de dépôt ouvert : adresse permanente + facture
      const k = await keyFor(user.id);
      await db.from("coffre_keys").update({ opened_at: new Date().toISOString(), next_scan: new Date().toISOString() }).eq("id", k.id);
      let amount = null;
      if (body.plan) amount = await rpc("coffre_invoice", { p_user: user.id, p_plan: body.plan, p_months: +body.months });
      const px: Record<string, number> = {};
      for (const [s, sym] of [["bnb", "BNBUSDT"], ["eth", "ETHUSDT"], ["pol", "POLUSDT"], ["trx", "TRXUSDT"]]) px[s] = await price(sym).catch(() => 0);
      for (const E of Object.values(EVM)) for (const [k, [, , sym]] of Object.entries(E.tokens)) if (sym) px[k] = await price(sym).catch(() => 0);
      return out({ tron: k.tron, evm: k.evm, amount, px });
    }
    if (a === "check") { // vérifie maintenant l'adresse du joueur (pendant qu'il attend)
      const { data: k } = await db.from("coffre_keys").select("*").eq("user_id", user.id).maybeSingle();
      if (!k) return out({ error: "no key" }, 404);
      if (await rpc("coffre_lock", { p_secs: 60 })) {
        try { await scanKey(k, await reservoir()); } finally { await rpc("coffre_unlock", {}); }
      }
      const [{ data: kk }, { data: inv }, { data: dep }, { data: pr }] = await Promise.all([
        db.from("coffre_keys").select("balance_usd").eq("id", k.id).single(),
        db.from("coffre_invoices").select("plan,months,amount,status,paid_at").eq("user_id", user.id).order("id", { ascending: false }).limit(1).maybeSingle(),
        db.from("coffre_deposits").select("asset,amount,usd,created_at").eq("user_id", user.id).order("id", { ascending: false }).limit(5),
        db.from("profiles").select("plan,premium_until").eq("id", user.id).single(),
      ]);
      return out({ balance: kk?.balance_usd ?? 0, invoice: inv, deposits: dep, profile: pr });
    }

    // ----- admin -----
    const { data: adm } = await db.from("admins").select("id").eq("id", user.id).maybeSingle();
    if (!adm) return out({ error: "admin" }, 403);
    if (a === "admin_status") {
      const resv = await reservoir(), c = await cfg();
      const bal: Record<string, number | null> = {};
      bal.trx = await tronTrx(resv.tron).catch(() => null);
      for (const [n, E] of Object.entries(EVM)) bal[E.native] = await pc(n).getBalance({ address: resv.evm }).then((v: bigint) => Number(formatUnits(v, 18))).catch(() => null);
      const [{ data: dep }, { data: logs }, { data: held }, { count }] = await Promise.all([
        db.from("coffre_deposits").select("user_id,asset,amount,usd,tx,created_at").order("id", { ascending: false }).limit(50),
        db.from("coffre_log").select("kind,asset,amount,tx,info,created_at").neq("kind", "credit").order("id", { ascending: false }).limit(30),
        db.from("coffre_assets").select("held_usd").gt("held_usd", 0),
        db.from("coffre_keys").select("id", { count: "exact", head: true }).eq("role", "user"),
      ]);
      const ids = [...new Set((dep ?? []).map((d: any) => d.user_id).filter(Boolean))];
      const { data: pf } = ids.length ? await db.from("profiles").select("id,email").in("id", ids) : { data: [] };
      const em: Record<string, string> = {}; (pf ?? []).forEach((p: any) => (em[p.id] = p.email));
      return out({ cfg: c, reservoir: { tron: resv.tron, evm: resv.evm, bal }, wallets: count ?? 0,
        held: (held ?? []).reduce((s: number, r: any) => s + +r.held_usd, 0),
        deposits: (dep ?? []).map((d: any) => ({ ...d, email: em[d.user_id] ?? "" })), logs });
    }
    if (a === "admin_cfg") {
      const ot = String(body.owner_tron ?? "").trim(), oe = String(body.owner_evm ?? "").trim();
      if (ot && !isTron(ot)) return out({ error: "Adresse TRON invalide" }, 400);
      if (oe && !isEvm(oe)) return out({ error: "Adresse 0x invalide" }, 400);
      const th: Record<string, number> = {};
      for (const n of Object.keys(DEF_TH)) { const v = +(body.th?.[n] ?? DEF_TH[n]); th[n] = Math.max(5, Math.min(10000, v || DEF_TH[n])); }
      await db.from("coffre_cfg").upsert([{ k: "owner_tron", v: ot }, { k: "owner_evm", v: oe ? getAddress(oe) : "" }, { k: "th", v: th }]);
      return out({ ok: true });
    }
    if (a === "admin_fb_capi") { // jeton Facebook (API Conversions) : vérifié puis gardé côté serveur, jamais renvoyé
      const tok = String(body.token ?? "").trim();
      if (tok) {
        const r = await fetch(`https://graph.facebook.com/v21.0/1886610609319943?fields=id,name&access_token=${encodeURIComponent(tok)}`).then((x) => x.json()).catch(() => null);
        let nm = r?.name ?? "OVOFA NEW";
        if (!r?.id) { // un jeton API Conversions peut envoyer des événements sans pouvoir lire le pixel : on teste l'envoi (vide)
          const e = await fetch(`https://graph.facebook.com/v21.0/1886610609319943/events?access_token=${encodeURIComponent(tok)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ data: [] }) }).then((x) => x.json()).catch(() => null);
          const c = e?.error?.code;
          if (!e || c === 190 || c === 10 || c === 200 || (c >= 200 && c < 300)) return out({ error: "Jeton refusé par Facebook : " + (e?.error?.message ?? r?.error?.message ?? "") }, 200);
          nm = "OVOFA NEW";
        }
        await db.from("coffre_cfg").upsert({ k: "fbcapi", v: { token: tok, name: nm, at: new Date().toISOString() } });
      }
      const { data } = await db.from("coffre_cfg").select("v").eq("k", "fbcapi").maybeSingle();
      const v: any = data?.v;
      return out(v ? { ok: true, set: true, name: v.name, end: "…" + String(v.token).slice(-4) } : { ok: true, set: false });
    }
    if (a === "admin_foot_key") { // clé API-Football : vérifiée puis gardée côté serveur, jamais renvoyée
      const key = String(body.key ?? "").trim();
      if (key) {
        const r = await fetch("https://v3.football.api-sports.io/status", { headers: { "x-apisports-key": key } }).then((x) => x.json()).catch(() => null);
        const rs = r?.response;
        if (!rs || Array.isArray(rs) || !rs.subscription) return out({ error: "Clé refusée par API-Football" }, 400);
        await db.from("coffre_cfg").upsert({ k: "apifootball", v: { key, plan: rs.subscription.plan, limit: rs.requests?.limit_day ?? null, at: new Date().toISOString() } });
      }
      const { data } = await db.from("coffre_cfg").select("v").eq("k", "apifootball").maybeSingle();
      const v: any = data?.v;
      return out(v ? { ok: true, set: true, plan: v.plan, limit: v.limit, end: "…" + String(v.key).slice(-4) } : { ok: true, set: false });
    }
    if (a === "admin_sweep") return out(await tick(true));
    if (a === "admin_backup") {
      if (String(body.pass ?? "").length < 10) return out({ error: "Mot de passe de 10 caractères minimum" }, 400);
      return out(await backup(String(body.pass)));
    }
    return out({ error: "action" }, 400);
  } catch (e) {
    return out({ error: (e as Error).message }, 500);
  }
});
