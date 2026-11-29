(() => {
  "use strict";

  const state = {
    walletFiles: [], tokenFile: null, metadataFile: null, metadataCount: 0,
    activities: [], tokenRows: [], entries: [], wallets: [], links: [], signals: [], reviewQueue: [],
    corrections: new Map(), graphPositions: {},
    tokenMetadata: new Map(), tokenDatabase: new Map(), importedMetadata: new Map()
  };
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));
  const dialog = $("#import-dialog");
  const globalSearchDialog = $("#global-search-dialog");
  const walletInput = $("#wallet-files");
  const tokenInput = $("#token-file");
  const metadataInput = $("#metadata-file");
  const SYSTEM_PROGRAM = "11111111111111111111111111111111";
  const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
  const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";
  const wrappedSolMetadata = { mint: WRAPPED_SOL_MINT, decimals: 9, symbol: "wSOL", name: "Wrapped SOL" };
  const bundledTokenRecords = new Map();
  const bundledMemecoinRecords = new Map();
  const bundledStablecoinRecords = new Map();
  const bundledCommodityRecords = new Map();
  const bundledStockRecords = new Map();
  const userTokenRecords = new Map();
  const hiddenTokenMints = new Set();
  const bundledTokenMetadata = new Map([[WRAPPED_SOL_MINT.toLowerCase(), wrappedSolMetadata]]);
  const SESSION_STORAGE_KEY = "themis.sessions.v1";
  const CATALOG_STORAGE_KEY = "themis.shared-token-catalog.v1";
  const WALLET_ANNOTATIONS_KEY = "themis.wallet-annotations.v1";
  const WORKSPACE_MODE_KEY = "themis.workspace-mode.v1";
  const SOLSCAN_BASE_URL = "https://solscan.io";
  let sessions = [];
  let walletAnnotations = new Map();
  let currentSessionId = "";
  let sessionDialogMode = "create";
  let activeRegistryTab = "all";
  let activeWalletTab = "all";
  let selectedWalletAddresses = new Set();
  let workspaceMode = "quick";
  let activeSessionBaseline = null;
  let pendingSessionAction = null;
  let activeContextTarget = null;
  let graphEntities = [];
  let selectedGraphKey = "";
  let graphDrag = null;
  let globalSearchItems = [];
  let suppressGraphClick = false;
  let localStorageReady = true;
  const bundledTokens = Array.isArray(window.THEMIS_TOKEN_REGISTRY) ? window.THEMIS_TOKEN_REGISTRY : [];
  const bundledMemecoins = Array.isArray(window.THEMIS_MEMECOIN_REGISTRY) ? window.THEMIS_MEMECOIN_REGISTRY : [];
  const bundledStablecoins = Array.isArray(window.THEMIS_STABLECOIN_REGISTRY) ? window.THEMIS_STABLECOIN_REGISTRY : [];
  const bundledCommodities = Array.isArray(window.THEMIS_COMMODITY_REGISTRY) ? window.THEMIS_COMMODITY_REGISTRY : [];
  const bundledStocks = Array.isArray(window.THEMIS_STOCK_REGISTRY) ? window.THEMIS_STOCK_REGISTRY : [];

  function bundledTokenRecord(token, registryType) {
    const mint = String(token.mint_address || token.address || "").trim();
    const decimals = parseDecimals(token.decimals);
    if (!mint || decimals === null) return null;
    return {
      mint,
      symbol: String(token.symbol || "").trim(),
      name: String(token.name || "").trim(),
      decimals,
      chain: String(token.chain || "").trim(),
      category: String(token.category || "").trim(),
      program: String(token.program || "").trim(),
      tokenStandard: String(token.token_standard || "").trim(),
      riskFlags: String(token.risk_flags || "").trim(),
      holders: String(token.holders || "").trim(),
      top10HolderPct: String(token.top10_holder_pct || "").trim(),
      creatorAddress: String(token.creator_address || "").trim(),
      updateAuthority: String(token.update_authority || "").trim(),
      isMutable: String(token.is_mutable || "").trim(),
      vettingStatus: String(token.vetting_status || "").trim(),
      description: String(token.description || "").trim(),
      websiteUrl: String(token.website_url || "").trim(),
      twitterUrl: String(token.twitter_url || "").trim(),
      totalSupply: String(token.total_supply || "").trim(),
      dataSource: String(token.data_source || "").trim(),
      lastUpdated: String(token.last_updated_utc || "").trim(),
      registryType,
      isMemecoin: registryType === "memecoins"
    };
  }

  function registryTypeFor(record) {
    const category = String(record.category || "").toLowerCase();
    if (record.isMemecoin || /memecoin/.test(category)) return "memecoins";
    if (/stablecoin/.test(category)) return "stablecoins";
    if (/commodity|commodities|precious.?metal/.test(category)) return "commodities";
    if (/stock|equity|equities|security|securities/.test(category)) return "stocks";
    return "tokens";
  }

  function withoutPriceFields(record) {
    const clean = { ...record };
    ["usd", "priceUsd", "marketCapUsd", "liquidityUsd", "volume24hUsd"].forEach((field) => delete clean[field]);
    return clean;
  }

  const registrySources = [
    ["tokens", bundledTokens, bundledTokenRecords],
    ["memecoins", bundledMemecoins, bundledMemecoinRecords],
    ["stablecoins", bundledStablecoins, bundledStablecoinRecords],
    ["commodities", bundledCommodities, bundledCommodityRecords],
    ["stocks", bundledStocks, bundledStockRecords]
  ];
  for (const [registryType, tokens, target] of registrySources) {
    for (const token of tokens) {
      const record = bundledTokenRecord(token, registryType);
      if (!record) continue;
      const key = record.mint.toLowerCase();
      target.set(key, record);
      bundledTokenMetadata.set(key, { mint: record.mint, symbol: record.symbol, name: record.name, decimals: record.decimals });
    }
  }
  state.tokenMetadata = new Map(bundledTokenMetadata);
  state.tokenDatabase = new Map(registrySources.flatMap(([, , records]) => Array.from(records)));
  state.metadataCount = state.tokenDatabase.size;

  const aliases = {
    wallet: ["wallet", "walletaddress", "owner", "owneraddress", "holder", "holderaddress", "tokenholder", "tokenholderaddress", "account", "accountaddress", "signer", "address", "authority"],
    sender: ["from", "source", "sender", "senderaddress"],
    counterparty: ["counterparty", "counterpartyaddress", "to", "recipient", "destination", "receiver"],
    tx: ["signature", "txhash", "transactionhash", "transactionid", "txid", "hash", "transaction"],
    token: ["token", "tokenname", "symbol", "asset", "coin"],
    mint: ["mint", "tokenaddress", "tokenmint", "contractaddress", "assetaddress"],
    type: ["type", "action", "side", "changetype", "transactiontype", "txtype", "activitytype"],
    program: ["program", "programid", "programname", "programaddress"],
    instruction: ["instruction", "instructionname", "instructiontype"],
    amount: ["amount", "tokenamount", "quantity", "value", "tokenchange", "change"],
    rawAmount: ["rawamount", "amountraw", "tokenamountraw", "rawtokenamount", "amountinbaseunits", "lamports"],
    decimals: ["decimals", "tokendecimals", "decimalplaces"],
    time: ["timestamp", "time", "blocktime", "datetime", "date", "blocktimestamp"]
  };

  function normalizeHeader(value) {
    return String(value || "").replace(/^\uFEFF/, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function parseCsv(text) {
    const sample = text.slice(0, 5000);
    const candidates = [",", ";", "\t"];
    let delimiter = ",";
    let highest = -1;
    for (const candidate of candidates) {
      let columns = 0;
      let quoted = false;
      for (let i = 0; i < sample.length; i++) {
        if (sample[i] === '"') {
          if (quoted && sample[i + 1] === '"') i++;
          else quoted = !quoted;
        } else if (sample[i] === candidate && !quoted) columns++;
        else if ((sample[i] === "\n" || sample[i] === "\r") && !quoted) break;
      }
      if (columns > highest) { highest = columns; delimiter = candidate; }
    }

    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (char === delimiter && !quoted) {
        row.push(cell); cell = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some((item) => item.trim() !== "")) rows.push(row);
        row = [];
      } else cell += char;
    }
    if (cell.length || row.length) {
      row.push(cell);
      if (row.some((item) => item.trim() !== "")) rows.push(row);
    }
    if (rows.length < 2) throw new Error("This CSV has no data rows. Check that the selected file contains a header and at least one row.");
    const headers = rows[0].map((value) => value.replace(/^\uFEFF/, "").trim());
    return rows.slice(1).map((cells) => {
      const record = {};
      headers.forEach((header, index) => { record[header] = (cells[index] || "").trim(); });
      return record;
    });
  }

  function getValue(row, key) {
    const normalized = new Map(Object.entries(row).map(([name, value]) => [normalizeHeader(name), value]));
    for (const alias of aliases[key]) {
      const value = normalized.get(alias);
      if (value !== undefined && value !== "") return value;
    }
    return "";
  }

  function numberValue(value) {
    if (value === undefined || value === null || value === "") return null;
    const cleaned = String(value).replace(/[,$\s]/g, "").replace(/[()]/g, (char) => char === "(" ? "-" : "");
    const number = Number(cleaned);
    return Number.isFinite(number) ? number : null;
  }

  function rawIntegerValue(value) {
    if (value === undefined || value === null || value === "") return null;
    const cleaned = String(value).replace(/[,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
    return /^[+-]?\d+$/.test(cleaned) ? cleaned : null;
  }

  function formatRawInteger(value) {
    const text = String(value);
    const sign = text.startsWith("-") ? "-" : "";
    const digits = text.replace(/^[+-]/, "").replace(/^0+(?=\d)/, "");
    return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function scaleRawAmount(value, decimals) {
    const text = String(value);
    const sign = text.startsWith("-") ? "-" : "";
    let digits = text.replace(/^[+-]/, "").replace(/^0+(?=\d)/, "");
    if (decimals === 0) return sign + formatRawInteger(digits);
    digits = digits.padStart(decimals + 1, "0");
    const split = digits.length - decimals;
    const integer = digits.slice(0, split).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const fraction = digits.slice(split).replace(/0+$/, "");
    return `${sign}${integer}${fraction ? `.${fraction}` : ""}`;
  }

  function parseDecimals(value) {
    const number = numberValue(value);
    return Number.isInteger(number) && number >= 0 && number <= 255 ? number : null;
  }

  function mergeNonEmpty(base, next) {
    const merged = { ...base };
    for (const [key, value] of Object.entries(next)) {
      if (value !== "" && value !== null && value !== undefined) merged[key] = value;
    }
    return merged;
  }

  function inferDirection(type, amount) {
    const text = String(type || "").toLowerCase();
    if (/\b(buy|purchase|receive|received|deposit|inbound|swap in|swap-in)\b/.test(text)) return "in";
    if (/\b(sell|sale|send|sent|withdraw|outbound|swap out|swap-out)\b/.test(text)) return "out";
    if (amount !== null && amount < 0) return "out";
    if (amount !== null && amount > 0) return "in";
    return "unknown";
  }

  function timestampValue(rawTime) {
    const text = String(rawTime || "").trim();
    const numericTime = text && /^\d{10,13}$/.test(text) ? Number(text) * (text.length === 10 ? 1000 : 1) : NaN;
    const parsedTime = Number.isFinite(numericTime) ? numericTime : text ? Date.parse(text) : NaN;
    return Number.isFinite(parsedTime) ? parsedTime : null;
  }

  function normalizeRows(rows, filename, source) {
    const fallbackLabel = filename.replace(/\.csv$/i, "").trim() || "Unnamed wallet";
    const importId = newSessionId();
    return rows.map((row, index) => {
      const directWallet = getValue(row, "wallet").trim();
      const sender = getValue(row, "sender").trim();
      const recipient = getValue(row, "counterparty").trim();
      const wallet = directWallet || (fallbackLabel === sender || fallbackLabel === recipient ? fallbackLabel : sender || fallbackLabel);
      let counterparty = recipient;
      if (sender && recipient && wallet === recipient) counterparty = sender;
      else if (!counterparty && sender && sender !== wallet) counterparty = sender;
      const amount = numberValue(getValue(row, "amount"));
      const rawAmount = rawIntegerValue(getValue(row, "rawAmount"));
      const rawTime = getValue(row, "time");
      return {
        rowId: `${source}:${importId}:${index}`,
        sourceFile: filename,
        sourceRow: index + 2,
        wallet: wallet.trim(),
        counterparty,
        tx: getValue(row, "tx").trim(),
        token: getValue(row, "token").trim(),
        mint: getValue(row, "mint").trim(),
        type: getValue(row, "type").trim(),
        program: getValue(row, "program").trim(),
        instruction: getValue(row, "instruction").trim(),
        direction: inferDirection(getValue(row, "type"), rawAmount === null ? amount : rawAmount.startsWith("-") ? -1 : rawAmount === "0" ? 0 : 1),
        amount,
        rawAmount,
        decimals: parseDecimals(getValue(row, "decimals")),
        timestamp: timestampValue(rawTime),
        timeLabel: rawTime,
        source
      };
    }).filter((item) => item.wallet);
  }

  function applyRowCorrection(item) {
    const correction = state.corrections.get(item.rowId);
    if (!correction) return { ...item, sourceRowIds: item.sourceRowIds || (item.rowId ? [item.rowId] : []) };
    const next = { ...item, ...correction };
    ["wallet", "counterparty", "tx", "token", "mint", "type", "program", "instruction", "timeLabel"]
      .forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(correction, field)) next[field] = String(correction[field] || "").trim();
      });
    if (Object.prototype.hasOwnProperty.call(correction, "amount")) next.amount = numberValue(correction.amount);
    if (Object.prototype.hasOwnProperty.call(correction, "rawAmount")) next.rawAmount = rawIntegerValue(correction.rawAmount);
    if (Object.prototype.hasOwnProperty.call(correction, "decimals")) next.decimals = parseDecimals(correction.decimals);
    if (Object.prototype.hasOwnProperty.call(correction, "timeLabel")) next.timestamp = timestampValue(next.timeLabel);
    if (["in", "out", "unknown"].includes(correction.direction)) next.direction = correction.direction;
    else {
      const directionAmount = next.rawAmount === null ? next.amount : Number(next.rawAmount);
      next.direction = inferDirection(next.type, Number.isFinite(directionAmount) ? directionAmount : null);
    }
    return {
      ...next,
      correctionApplied: true,
      correctedFields: Object.keys(correction),
      sourceRowIds: item.sourceRowIds || (item.rowId ? [item.rowId] : [])
    };
  }

  function parseTokenMetadata(text, filename) {
    let records;
    if (/\.json$/i.test(filename)) {
      let parsed;
      try { parsed = JSON.parse(text); }
      catch { throw new Error("Token metadata JSON is invalid or incomplete."); }
      records = Array.isArray(parsed) ? parsed
        : Array.isArray(parsed.tokens) ? parsed.tokens
          : Array.isArray(parsed.data) ? parsed.data
            : parsed.data && Array.isArray(parsed.data.tokens) ? parsed.data.tokens
              : parsed.default && Array.isArray(parsed.default.tokens) ? parsed.default.tokens : [];
    } else records = parseCsv(text);

    const metadata = new Map();
    for (const record of records) {
      const fields = new Map(Object.entries(record).map(([name, value]) => [normalizeHeader(name), value]));
      const read = (...names) => {
        for (const name of names) {
          const value = fields.get(name);
          if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
        }
        return "";
      };
      const mint = read("mint", "mintaddress", "address", "tokenaddress");
      const decimals = parseDecimals(fields.get("decimals"));
      const chainId = fields.get("chainid");
      const chain = read("chain");
      if (chainId !== undefined && String(chainId) !== "101") continue;
      if (chain && !/^(sol|solana)$/i.test(chain)) continue;
      if (!mint || decimals === null) continue;
      metadata.set(mint.toLowerCase(), {
        mint,
        decimals,
        symbol: read("symbol"),
        name: read("name"),
        chain,
        category: read("category"),
        program: read("program"),
        tokenStandard: read("tokenstandard"),
        riskFlags: read("riskflags"),
        holders: read("holders"),
        top10HolderPct: read("top10holderpct"),
        creatorAddress: read("creatoraddress"),
        updateAuthority: read("updateauthority"),
        isMutable: read("ismutable"),
        vettingStatus: read("vettingstatus"),
        description: read("description"),
        websiteUrl: read("websiteurl"),
        twitterUrl: read("twitterurl"),
        totalSupply: read("totalsupply"),
        dataSource: read("datasource"),
        lastUpdated: read("lastupdatedutc"),
        isMemecoin: /memecoin/i.test(read("category"))
      });
    }
    if (!metadata.size) throw new Error("No usable Solana token metadata found. Include mint/address and a decimals value (0–255).");
    return metadata;
  }

  function isNativeSol(item) {
    if (item.mint) return false;
    const asset = String(item.token || "").trim().toUpperCase();
    const type = String(item.type || "").trim().toLowerCase();
    const program = String(item.program || "").toLowerCase();
    const instruction = String(item.instruction || "").toLowerCase();
    return asset === "SOL" || asset === "NATIVE SOL" || /\b(native sol|sol transfer|lamports?)\b/.test(type)
      || program.includes(SYSTEM_PROGRAM.toLowerCase())
      || /system program/i.test(program)
      || (/system/i.test(program) && /transfer/i.test(instruction));
  }

  function classifyTransaction(item) {
    const description = `${item.type} ${item.program} ${item.instruction}`
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[_-]/g, " ")
      .toLowerCase();
    const hasTransferAction = /\b(transfer|send|sent|receive|received|deposit|withdraw|withdrawal)\b/.test(description);
    const isSwap = /\b(swap|trade|route|buy|purchase|sell|sale)\b/.test(description);
    const program = String(item.program || "").toLowerCase();
    const tokenProgram = program.includes(TOKEN_PROGRAM.toLowerCase())
      || program.includes(TOKEN_2022_PROGRAM.toLowerCase())
      || /spl.?token|token.?2022|token program/i.test(program);
    const systemProgram = program.includes(SYSTEM_PROGRAM.toLowerCase()) || /system program/i.test(program);
    const nativeSol = isNativeSol(item);
    const hasTokenAsset = Boolean(item.mint) || Boolean(item.token && !["SOL", "NATIVE SOL"].includes(item.token.toUpperCase()));

    if (isSwap) return {
      label: "Swap / trade",
      confidence: item.program || item.instruction ? "High" : "Medium",
      evidence: `Source label: ${item.type || item.instruction || "trade-like activity"}.`
    };
    if (hasTransferAction) {
      if (tokenProgram || (hasTokenAsset && !nativeSol)) return {
        label: "SPL token transfer",
        confidence: tokenProgram ? "High" : "Medium",
        evidence: tokenProgram ? "Token program is present in the source row." : "A token mint or non-SOL asset label is present with a transfer action."
      };
      if (nativeSol || systemProgram) return {
        label: "Native SOL transfer",
        confidence: systemProgram ? "High" : "Medium",
        evidence: systemProgram ? "System Program is present in the source row." : "SOL is labeled as the asset with a transfer action."
      };
      return {
        label: "Transfer: asset unclear",
        confidence: "Low",
        evidence: "A transfer-like label is present, but no mint or System Program evidence identifies the asset."
      };
    }
    if (tokenProgram) return { label: "SPL token activity", confidence: "Medium", evidence: "Token program is present, but the row does not confirm a transfer." };
    if (systemProgram) return { label: "System Program activity", confidence: "Medium", evidence: "System Program is present, but the row does not confirm a transfer." };
    if (hasTokenAsset) return { label: "Token activity: transfer unconfirmed", confidence: "Low", evidence: "A token or mint is present, but no transfer action is identified." };
    return { label: "Unclassified", confidence: "Low", evidence: "The imported columns do not identify the instruction or asset." };
  }

  function enrichEntry(item) {
    const metadata = item.mint ? state.tokenMetadata.get(item.mint.toLowerCase()) : null;
    const tokenRecord = item.mint ? state.tokenDatabase.get(item.mint.toLowerCase()) : null;
    const decimals = item.decimals !== null ? item.decimals
      : metadata ? metadata.decimals
        : isNativeSol(item) ? 9 : null;
    const displayAmount = item.rawAmount !== null
      ? decimals === null ? null : scaleRawAmount(item.rawAmount, decimals)
      : item.amount;
    const classification = classifyTransaction(item);
    const reasons = [];
    if (item.rawAmount !== null && decimals === null) reasons.push("Raw token units have no known decimals.");
    if (classification.label === "Transfer: asset unclear") reasons.push("Transfer action is present, but the asset or program is not identified.");
    return {
      ...item,
      decimals,
      decimalsSource: item.decimals !== null ? "CSV row" : metadata ? "Local token registry" : isNativeSol(item) ? "Native SOL (9)" : "",
      displayAmount,
      assetLabel: item.token || metadata?.symbol || metadata?.name || (isNativeSol(item) ? "SOL" : item.mint ? compactAddress(item.mint) : "Unknown asset"),
      tokenRecord,
      classification,
      reviewReasons: reasons
    };
  }

  function compactAddress(value) {
    if (!value) return "Unknown";
    return value.length > 15 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value;
  }

  function solscanUrl(kind, value) {
    const address = String(value || "").trim();
    const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
    const signaturePattern = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
    const valid = kind === "transaction" ? signaturePattern.test(address) : addressPattern.test(address);
    if (!valid) return "";
    const page = kind === "transaction" ? "tx" : kind === "token" ? "token" : "account";
    return `${SOLSCAN_BASE_URL}/${page}/${encodeURIComponent(address)}`;
  }

  function solscanLink(kind, value, label, title) {
    const url = solscanUrl(kind, value);
    if (!url) return escapeHtml(label);
    return `<a class="explorer-link" href="${url}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title)}">${escapeHtml(label)}</a>`;
  }

  function formatNumber(value, digits = 2) {
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value);
  }

  function formatTime(value) {
    if (!value) return "Unknown";
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString() : value;
  }

  function analyze() {
    const allRows = [...state.activities, ...state.tokenRows].map(applyRowCorrection);
    const deduped = new Map();
    const unkeyed = [];
    for (const item of allRows) {
      if (!item.tx) {
        unkeyed.push({ ...item, sourceRowIds: item.sourceRowIds || (item.rowId ? [item.rowId] : []) });
        continue;
      }
      const key = JSON.stringify([item.tx, item.wallet, item.direction, item.rawAmount === null ? item.amount : item.rawAmount]);
      if (!deduped.has(key)) deduped.set(key, []);
      const matches = deduped.get(key);
      const existing = matches.find((candidate) => {
        if (candidate.mint && item.mint) return candidate.mint.toLowerCase() === item.mint.toLowerCase();
        if (candidate.token && item.token) return candidate.token.toLowerCase() === item.token.toLowerCase();
        return true;
      });
      if (!existing) matches.push({ ...item, sourceRowIds: item.sourceRowIds || (item.rowId ? [item.rowId] : []) });
      else {
        const sourceRowIds = new Set([...(existing.sourceRowIds || []), ...(item.sourceRowIds || (item.rowId ? [item.rowId] : []))]);
        existing.sourceRowIds = Array.from(sourceRowIds);
        if (item.correctionApplied && !existing.correctionApplied) {
          ["wallet", "counterparty", "tx", "token", "mint", "type", "program", "instruction", "amount", "rawAmount", "decimals", "direction", "timeLabel", "timestamp"]
            .forEach((field) => { existing[field] = item[field]; });
          existing.correctionApplied = true;
          existing.correctedFields = item.correctedFields;
        }
        const correctedFields = existing.correctedFields || [];
        if (!correctedFields.includes("mint")) existing.mint = existing.mint || item.mint;
        if (!correctedFields.includes("token")) existing.token = existing.token || item.token;
        if (!correctedFields.includes("type")) existing.type = existing.type || item.type;
        if (!correctedFields.includes("program")) existing.program = existing.program || item.program;
        if (!correctedFields.includes("instruction")) existing.instruction = existing.instruction || item.instruction;
        if (!correctedFields.includes("rawAmount")) existing.rawAmount = existing.rawAmount === null ? item.rawAmount : existing.rawAmount;
        if (!correctedFields.includes("decimals")) existing.decimals = existing.decimals === null ? item.decimals : existing.decimals;
        if (!correctedFields.includes("timestamp")) existing.timestamp = existing.timestamp || item.timestamp;
        if (!correctedFields.includes("timeLabel")) existing.timeLabel = existing.timeLabel || item.timeLabel;
        const sources = new Set(`${existing.source} + ${item.source}`.split(" + "));
        existing.source = sources.size > 1 ? "wallet + token CSV" : existing.source;
      }
    }
    const entries = [...unkeyed, ...Array.from(deduped.values()).flat()].map(enrichEntry);
    state.entries = entries;
    const grouped = new Map();
    for (const item of entries) {
      if (!grouped.has(item.wallet)) grouped.set(item.wallet, []);
      grouped.get(item.wallet).push(item);
    }
    state.wallets = Array.from(grouped, ([address, items]) => {
      const incoming = items.filter((item) => item.direction === "in").length;
      const outgoing = items.filter((item) => item.direction === "out").length;
      const counterparties = new Set(items.map((item) => item.counterparty).filter((value) => value && value !== address));
      const label = state.walletFiles.find((file) => file.label === address)?.label || "";
      let role = "Unclassified";
      if (items.some((item) => /swap|liquidity|\blp\b|route/i.test(item.type))) role = "Swap / LP clue";
      else if (incoming > 0 && outgoing > 0) {
        if (incoming >= outgoing * 1.7) role = "Accumulator clue";
        else if (outgoing >= incoming * 1.7) role = "Distributor clue";
        else role = "Active trader clue";
      } else if (incoming > 0) role = "Receive-heavy clue";
      else if (outgoing > 0) role = "Send-heavy clue";
      return { address, label, items, incoming, outgoing, counterparties: counterparties.size, role };
    }).sort((a, b) => b.items.length - a.items.length);
    makeLinks(entries);
    makeReviewQueue(entries);
    makeSignals();
    render();
  }

  function makeLinks(entries) {
    const loadedWallets = new Set(state.wallets.map((wallet) => wallet.address));
    const evidence = new Map();
    const addEvidence = (a, b, reason) => {
      if (!a || !b || a === b || !loadedWallets.has(a) || !loadedWallets.has(b)) return;
      const pair = [a, b].sort();
      const key = pair.join("||");
      if (!evidence.has(key)) evidence.set(key, { a: pair[0], b: pair[1], tx: new Set(), counterparties: new Set() });
      if (reason.kind === "tx") evidence.get(key).tx.add(reason.value);
      else evidence.get(key).counterparties.add(reason.value);
    };
    const transactions = new Map();
    entries.forEach((item) => {
      if (item.tx) {
        if (!transactions.has(item.tx)) transactions.set(item.tx, new Set());
        transactions.get(item.tx).add(item.wallet);
      }
      addEvidence(item.wallet, item.counterparty, { kind: "counterparty", value: item.counterparty });
    });
    transactions.forEach((wallets, tx) => {
      const list = Array.from(wallets);
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) addEvidence(list[i], list[j], { kind: "tx", value: tx });
    });
    state.links = Array.from(evidence.values()).map((link) => ({
      ...link, tx: Array.from(link.tx), counterparties: Array.from(link.counterparties)
    })).sort((a, b) => (b.tx.length + b.counterparties.length) - (a.tx.length + a.counterparties.length));
  }

  function makeSignals() {
    const signals = [];
    if (state.reviewQueue.length) {
      const transactionChecks = state.reviewQueue.filter((item) => item.category === "Transaction").length;
      const metadataChecks = state.reviewQueue.filter((item) => item.category === "Token metadata" || item.category === "Token registry").length;
      signals.push({
        title: "Follow-up checks identified",
        detail: `${state.reviewQueue.length} item${state.reviewQueue.length === 1 ? "" : "s"} need verification${transactionChecks ? `, including ${transactionChecks} transaction check${transactionChecks === 1 ? "" : "s"}` : ""}${metadataChecks ? ` and ${metadataChecks} token-decimal check${metadataChecks === 1 ? "" : "s"}` : ""}. Open the review queue for evidence and next steps.`,
        kind: "review"
      });
    }
    const veryActive = state.wallets.filter((wallet) => wallet.items.length >= 10 && wallet.counterparties <= 1);
    if (veryActive.length) signals.push({
      title: "High activity with few named counterparties",
      detail: `${veryActive.length} loaded wallet${veryActive.length === 1 ? "" : "s"} ${veryActive.length === 1 ? "has" : "have"} at least 10 rows and no more than one distinct named counterparty. Missing counterparties in exports can produce this pattern.`,
      kind: "review"
    });
    const linked = state.links.filter((link) => link.tx.length || link.counterparties.length).length;
    if (linked) signals.push({
      title: "Loaded wallets have observable links",
      detail: `${linked} wallet pair${linked === 1 ? "" : "s"} share a transaction signature or name each other as counterparties in the imported rows. Inspect the evidence before inferring coordination.`,
      kind: "info"
    });
    if (!signals.length && state.wallets.length) signals.push({
      title: "No threshold-based patterns surfaced",
      detail: "This does not establish that the wallets are safe. Review source rows, time coverage, and any activity not represented in these CSVs.",
      kind: "info"
    });
    state.signals = signals;
  }

  function makeReviewQueue(entries) {
    const queue = [];
    const reviewedRegistryFacts = new Set();

    for (const item of entries) {
      const tokenRecord = item.tokenRecord;
      if (item.rawAmount !== null && item.decimals === null) {
        queue.push({
          category: "Token metadata",
          title: "Raw token amount has unknown decimals",
          subject: item.assetLabel,
          wallet: item.wallet,
          tx: item.tx,
          detail: `This row contains ${formatRawInteger(item.rawAmount)} base units, but the CSV and local library do not provide decimals. The app cannot tell the human-readable token amount yet.`,
          next: "Check the mint's decimals in a trusted source or load a local registry entry, then re-import the CSV."
        });
      }
      if (item.classification.label === "Transfer: asset unclear") {
        queue.push({
          category: "Transaction",
          title: "Transfer asset is not identified",
          subject: item.assetLabel,
          wallet: item.wallet,
          tx: item.tx,
          detail: "The CSV uses a transfer-like label, but does not include a recognizable token mint or native SOL program. The app cannot identify what asset moved.",
          next: "Open the signature in a trusted Solana explorer and check its instructions and accounts. This app does not fetch that data."
        });
      }
      const registryKey = tokenRecord ? tokenRecord.mint.toLowerCase() : "";
      if (tokenRecord && tokenRecord.riskFlags && !reviewedRegistryFacts.has(`risk:${registryKey}`)) {
        reviewedRegistryFacts.add(`risk:${registryKey}`);
        queue.push({
          category: "Token registry",
          title: "Starter database includes a token risk flag",
          subject: tokenRecord.symbol || tokenRecord.name || compactAddress(tokenRecord.mint),
          wallet: item.wallet,
          tx: item.tx,
          detail: `The local token file has a risk_flags entry for this mint: ${tokenRecord.riskFlags}. This is only what the supplied file says.`,
          next: "Check the flag's definition and verify the mint using current, independent information."
        });
      }
      if (tokenRecord && tokenRecord.updateAuthority && /^(true|1|yes)$/i.test(tokenRecord.isMutable) && !reviewedRegistryFacts.has(`authority:${registryKey}`)) {
        reviewedRegistryFacts.add(`authority:${registryKey}`);
        queue.push({
          category: "Token registry",
          title: "Mutable token metadata has an update authority",
          subject: tokenRecord.symbol || tokenRecord.name || compactAddress(tokenRecord.mint),
          wallet: item.wallet,
          tx: item.tx,
          detail: `The supplied token file says metadata can be changed and lists ${compactAddress(tokenRecord.updateAuthority)} as its update authority.`,
          next: "Find out what that authority can change and who controls it. Mutable metadata alone does not prove abuse."
        });
      }
      const top10 = Number(String(tokenRecord?.top10HolderPct || "").replace("%", ""));
      if (tokenRecord && Number.isFinite(top10) && top10 >= 80 && !reviewedRegistryFacts.has(`holders:${registryKey}`)) {
        reviewedRegistryFacts.add(`holders:${registryKey}`);
        queue.push({
          category: "Token registry",
          title: "Registry reports concentrated top-holder ownership",
          subject: tokenRecord.symbol || tokenRecord.name || compactAddress(tokenRecord.mint),
          wallet: item.wallet,
          tx: item.tx,
          detail: `The supplied token snapshot reports that its ten largest holders together own ${top10}%. The snapshot may be old or may count pools and exchange wallets.`,
          next: "Check the snapshot date and current holder distribution before drawing conclusions."
        });
      }
    }

    const concentratedWallets = state.wallets.filter((wallet) => wallet.items.length >= 10 && wallet.counterparties <= 1);
    for (const wallet of concentratedWallets) {
      queue.push({
        category: "Wallet",
        title: "High activity with few named counterparties",
        subject: compactAddress(wallet.address),
        wallet: wallet.address,
        detail: `This rule is triggered by 10 or more imported activity rows and no more than one named counterparty for this wallet. Missing columns or a partial export could explain the pattern.`,
        next: "Review several individual rows and confirm the CSV covers the relevant dates and counterparties."
      });
    }

    const rank = { "Token metadata": 0, "Token registry": 1, Transaction: 2, Wallet: 3, "Wallet group": 4 };
    state.reviewQueue = queue.sort((a, b) => rank[a.category] - rank[b.category]).slice(0, 200);
  }

  function render() {
    const hasData = state.wallets.length > 0 || state.tokenRows.length > 0;
    $("#empty-state").hidden = hasData;
    $("#overview-data").hidden = !hasData;
    $("#investigation-status").textContent = hasData ? `${state.wallets.length} wallets · local analysis` : "No data loaded";
    $("#wallet-nav-count").textContent = String(state.wallets.length);
    $("#transaction-nav-count").textContent = String(state.entries.length);
    $("#review-nav-count").textContent = String(state.reviewQueue.length);
    $("#wallet-count-eyebrow").textContent = String(state.wallets.length);
    $("#metric-wallets").textContent = String(state.wallets.length);
    $("#metric-activity").textContent = formatNumber(state.activities.length + state.tokenRows.length, 0);
    $("#metric-links").textContent = String(state.links.length);
    $("#metric-signals").textContent = String(state.reviewQueue.length);
    $("#metric-activity-note").textContent = `${state.walletFiles.length} wallet file${state.walletFiles.length === 1 ? "" : "s"}${state.tokenFile ? " + token CSV" : ""}`;
    renderWalletTabs();
    $("#overview-wallet-rows").innerHTML = state.wallets.length ? state.wallets.slice(0, 5).map(walletRow).join("") : `<tr><td colspan="5" class="no-signals">No wallet rows detected. Check the imported CSV columns.</td></tr>`;
    $("#wallet-table-rows").innerHTML = state.wallets.length ? state.wallets.map(walletDetailRow).join("") : `<tr><td colspan="9" class="no-signals">No wallet activity loaded yet.</td></tr>`;
    $("#wallet-table-caption").textContent = state.wallets.length ? `${state.wallets.length} wallet${state.wallets.length === 1 ? "" : "s"} · ${state.activities.length} wallet rows` : "Import wallet CSVs to get started";
    renderWalletTabSummary();
    renderWalletCohort();
    $("#signal-list").innerHTML = state.signals.length ? state.signals.map((signal) => `<div class="signal-item"><i class="signal-indicator ${signal.kind === "info" ? "info" : ""}"></i><div><strong>${escapeHtml(signal.title)}</strong><p>${escapeHtml(signal.detail)}</p></div></div>`).join("") : `<div class="no-signals">No data to evaluate yet.</div>`;
    renderConnections();
    renderTransactions();
    renderReviewQueue();
    renderToken();
    renderTokenRegistry();
    renderReport();
    filterWallets();
  }

  function amountLabel(item) {
    if (item.displayAmount !== null && item.displayAmount !== undefined) {
      if (typeof item.displayAmount === "string") return item.displayAmount;
      const digits = item.decimals === null ? 8 : Math.min(item.decimals, 12);
      return formatNumber(item.displayAmount, digits);
    }
    if (item.rawAmount !== null) return `${formatRawInteger(item.rawAmount)} raw`;
    return "-";
  }

  function searchCurrentInvestigation(query = "") {
    const needle = query.trim().toLowerCase();
    const matches = [];
    state.wallets.forEach((wallet) => {
      const annotation = walletAnnotation(wallet.address);
      const label = walletDisplayName(wallet);
      const searchText = [label, wallet.address, wallet.role, roleDisplayLabel(wallet.role), ...(annotation.tags || []), annotation.notes]
        .filter(Boolean).join(" ").toLowerCase();
      if (!needle || searchText.includes(needle)) matches.push({
        kind: "Wallet",
        label,
        detail: `${compactAddress(wallet.address)} · ${wallet.items.length} activity rows · ${roleDisplayLabel(wallet.role)}`,
        searchText,
        value: wallet.address
      });
    });
    const transactionsBySignature = new Map();
    state.entries.forEach((item) => {
      if (!item.tx) return;
      const transaction = transactionsBySignature.get(item.tx) || {
        assets: new Set(),
        timestamp: 0,
        timeLabel: "",
        searchParts: [],
        classifications: new Set()
      };
      if (item.assetLabel) transaction.assets.add(item.assetLabel);
      if (item.classification.label) transaction.classifications.add(item.classification.label);
      transaction.timestamp = Math.max(transaction.timestamp, item.timestamp || 0);
      transaction.timeLabel = transaction.timeLabel || item.timeLabel || "";
      transaction.searchParts.push(item.wallet, item.counterparty, item.assetLabel, item.mint, item.type, item.classification.label, item.classification.evidence, amountLabel(item), item.timeLabel);
      transactionsBySignature.set(item.tx, transaction);
    });
    transactionsBySignature.forEach((transaction, signature) => {
      const searchText = [signature, ...transaction.searchParts].filter(Boolean).join(" ").toLowerCase();
      if (needle && !searchText.includes(needle)) return;
      const assets = Array.from(transaction.assets);
      const assetSummary = assets.slice(0, 2).join(", ") + (assets.length > 2 ? ` +${assets.length - 2}` : "");
      const detail = [transaction.timeLabel || formatTime(transaction.timestamp), assetSummary, Array.from(transaction.classifications).slice(0, 1)[0]]
        .filter(Boolean).join(" · ");
      matches.push({
        kind: "Transaction",
        label: compactAddress(signature),
        detail,
        searchText,
        value: signature,
        timestamp: transaction.timestamp
      });
    });
    const tokensByMint = new Map();
    state.entries.forEach((item) => {
      const label = item.assetLabel || item.token || compactAddress(item.mint);
      if (!item.mint && !label) return;
      const key = item.mint ? `mint:${item.mint.toLowerCase()}` : `label:${label.toLowerCase()}`;
      const token = tokensByMint.get(key) || {
        kind: "Token",
        label,
        detail: item.mint || "No mint address in imported rows",
        searchText: "",
        value: item.mint || label
      };
      token.searchText = [token.searchText, label, item.mint, item.token, item.classification.label].filter(Boolean).join(" ").toLowerCase();
      tokensByMint.set(key, token);
    });
    tokensByMint.forEach((token) => {
      if (!needle || token.searchText.includes(needle)) matches.push(token);
    });
    const kindOrder = { Wallet: 0, Token: 1, Transaction: 2 };
    matches.sort((a, b) => (kindOrder[a.kind] - kindOrder[b.kind])
      || (b.timestamp || 0) - (a.timestamp || 0));
    if (!needle) {
      const counts = { Wallet: 0, Transaction: 0, Token: 0 };
      return matches.filter((item) => {
        if (counts[item.kind] >= 5) return false;
        counts[item.kind]++;
        return true;
      });
    }
    return matches.slice(0, 40);
  }

  function renderGlobalSearch() {
    const query = $("#global-search-input").value;
    globalSearchItems = searchCurrentInvestigation(query);
    $("#global-search-results").innerHTML = globalSearchItems.length
      ? globalSearchItems.map((item, index) => `<button type="button" class="command-result" data-global-search-result="${index}"><span class="command-result-type">${item.kind.toUpperCase()}</span><span class="command-result-copy"><strong>${escapeHtml(item.label)}</strong><small>${escapeHtml(item.detail)}</small></span><span class="command-result-open">Open <span aria-hidden="true">↗</span></span></button>`).join("")
      : `<div class="global-search-empty">${query.trim() ? "No matching wallets, transactions, or tokens in this investigation." : "No searchable evidence is loaded in this investigation yet."}</div>`;
  }

  function openGlobalSearch() {
    if (!currentSessionId || globalSearchDialog.open || document.querySelector("dialog[open]")) return;
    $("#global-search-input").value = "";
    renderGlobalSearch();
    globalSearchDialog.showModal();
    $("#global-search-input").focus();
  }

  function openGlobalSearchResult(index) {
    const result = globalSearchItems[index];
    if (!result) return;
    globalSearchDialog.close();
    if (result.kind === "Wallet") {
      openWalletTab(result.value);
      return;
    }
    navigate("transactions");
    $("#transaction-search").value = result.value;
    filterTransactions();
    const row = $$("[data-transaction-search]").find((candidate) =>
      !candidate.hidden && candidate.dataset.transactionSearch.includes(result.value.toLowerCase()));
    if (row) row.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function renderTransactions() {
    const items = state.entries.slice().sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    $("#transaction-summary").textContent = items.length ? `${items.length} activity row${items.length === 1 ? "" : "s"}` : "No transactions loaded";
    $("#transaction-table-caption").textContent = items.length ? `${items.length} deduplicated activity rows` : "Import wallet or token CSVs to get started";
    $("#transaction-table-rows").innerHTML = items.length ? items.slice(0, 1000).map((item) => {
      const search = [item.tx, item.wallet, item.counterparty, item.token, item.mint, item.type, item.classification.label].join(" ").toLowerCase();
      const txCell = item.tx
        ? `${solscanLink("transaction", item.tx, compactAddress(item.tx), "Open this transaction on Solscan")} <button class="copy-value" data-copy="${escapeHtml(item.tx)}" title="Copy full transaction signature">Copy</button>`
        : `<span class="mono">No signature</span>`;
      const review = item.reviewReasons.length
        ? `<button class="review-link" data-goto="review">${item.reviewReasons.length} flag${item.reviewReasons.length === 1 ? "" : "s"}</button>`
        : `<span class="quiet-cell">-</span>`;
      const decimalsLabel = item.decimals === null ? "Unknown" : `${item.decimals} (${item.decimalsSource})`;
      const walletCellValue = solscanLink("account", item.wallet, compactAddress(item.wallet), "Open this wallet on Solscan");
      const counterpartyCellValue = solscanLink("account", item.counterparty, compactAddress(item.counterparty), "Open this wallet on Solscan");
      const assetCellValue = item.mint
        ? solscanLink("token", item.mint, item.assetLabel, "Open this token on Solscan")
        : escapeHtml(item.assetLabel);
      const sourceRowId = item.sourceRowIds && item.sourceRowIds[0];
      const editButton = sourceRowId ? `<button type="button" class="quiet-link advanced-only" data-edit-row="${escapeHtml(sourceRowId)}" title="Edit the original CSV row without changing its source data">Edit row</button>` : `<span class="quiet-cell">-</span>`;
      return `<tr data-transaction-search="${escapeHtml(search)}" data-transaction-wallet="${escapeHtml(item.wallet)}" data-transaction-counterparty="${escapeHtml(item.counterparty)}" data-context-kind="transaction" data-context-row-id="${escapeHtml(sourceRowId || "")}" data-context-wallet="${escapeHtml(item.wallet)}" data-context-tx="${escapeHtml(item.tx)}" data-context-mint="${escapeHtml(item.mint)}"><td class="mono">${escapeHtml(item.timeLabel || formatTime(item.timestamp))}</td><td>${txCell}</td><td class="mono">${walletCellValue}</td><td class="mono">${counterpartyCellValue}</td><td title="${escapeHtml(item.classification.evidence)}"><span class="role-chip ${item.classification.confidence === "Low" ? "neutral" : ""}">${escapeHtml(item.classification.label)}</span><span class="confidence-label">${escapeHtml(item.classification.confidence)}</span></td><td>${assetCellValue}</td><td class="mono">${escapeHtml(amountLabel(item))}</td><td class="mono">${escapeHtml(decimalsLabel)}</td><td>${review}</td><td>${editButton}</td></tr>`;
    }).join("") : `<tr><td colspan="10" class="no-signals">No transaction rows are available.</td></tr>`;
    updateTransactionScopeControls();
    filterTransactions();
  }

  function renderReviewQueue() {
    const queue = state.reviewQueue;
    $("#review-summary").textContent = queue.length ? `${queue.length} item${queue.length === 1 ? "" : "s"} to verify` : "No review items";
    const tokenCount = queue.filter((item) => item.category === "Token metadata" || item.category === "Token registry").length;
    const txCount = queue.filter((item) => item.category === "Transaction").length;
    const walletCount = queue.filter((item) => item.category === "Wallet" || item.category === "Wallet group").length;
    $("#review-summary-grid").innerHTML = [
      ["TOKEN DATA CHECKS", tokenCount],
      ["TRANSACTION CHECKS", txCount],
      ["WALLET PATTERN CHECKS", walletCount]
    ].map(([label, value]) => `<div class="token-summary-card"><span>${label}</span><strong>${value}</strong></div>`).join("");
    $("#review-queue-list").innerHTML = queue.length ? queue.map((item) => {
      const links = [];
      if (item.wallet) links.push(`<button class="quiet-link" data-open-wallet="${escapeHtml(item.wallet)}">Open wallet <span>→</span></button>`);
      if (item.tx) links.push(`<button class="quiet-link" data-open-transaction="${escapeHtml(item.tx)}">Open transaction <span>→</span></button>`);
      const category = ({ "Token metadata": "Token amount", "Token registry": "Token information", Transaction: "Transaction", Wallet: "Wallet activity", "Wallet group": "Wallet group" })[item.category] || item.category;
      const sourceRowId = item.tx ? state.entries.find((entry) => entry.tx === item.tx)?.sourceRowIds?.[0] : "";
      return `<article class="queue-item" data-context-kind="review" data-context-wallet="${escapeHtml(item.wallet || "")}" data-context-tx="${escapeHtml(item.tx || "")}" data-context-row-id="${escapeHtml(sourceRowId || "")}"><div class="queue-marker"></div><div class="queue-content"><div class="queue-meta"><span class="queue-category">${escapeHtml(category)}</span><span class="queue-subject">${escapeHtml(item.subject || "")}</span></div><h3>${escapeHtml(item.title)}</h3><div class="queue-explanation"><strong>Why this appeared</strong><p>${escapeHtml(item.detail)}</p></div><div class="queue-next"><strong>Suggested next step</strong><p>${escapeHtml(item.next)}</p></div><div class="queue-actions">${links.join("")}</div></div></article>`;
    }).join("") : `<div class="queue-empty"><span>✓</span><strong>No automated review clues found</strong><p>No configured rule matched the imported rows. That is not proof that a wallet or token is safe; this check only covers the data you loaded.</p></div>`;
  }

  function renderTokenRegistry() {
    const records = visibleRegistryRecords().sort((a, b) => (a.symbol || a.name).localeCompare(b.symbol || b.name));
    $("#registry-table-rows").innerHTML = records.length ? records.map((record) => {
      const label = record.symbol ? `${record.symbol}${record.name ? ` · ${record.name}` : ""}` : record.name || "Unnamed token";
      const search = [label, record.mint, record.category, record.program, record.tokenStandard, record.riskFlags, record.vettingStatus].join(" ").toLowerCase();
      const flags = [record.vettingStatus, record.riskFlags].filter(Boolean).join(" · ") || "No supplied flag";
      const source = userTokenRecords.has(record.mint.toLowerCase()) ? "Your shared catalog" : record.dataSource || "Bundled offline list";
      const tokenLink = solscanLink("token", record.mint, label, "Open this token on Solscan");
      const mintLink = solscanLink("token", record.mint, compactAddress(record.mint), "Open this token on Solscan");
      return `<tr data-registry-search="${escapeHtml(search)}" data-context-kind="token" data-context-mint="${escapeHtml(record.mint)}"><td>${tokenLink}</td><td>${mintLink} <button class="copy-value" data-copy="${escapeHtml(record.mint)}" title="Copy mint address">Copy</button></td><td class="mono">${record.decimals}</td><td>${escapeHtml(record.category || "Uncategorized")}</td><td>${escapeHtml(flags)}</td><td class="mono">${escapeHtml(source)}</td><td class="registry-actions"><button type="button" class="quiet-link" data-edit-token="${escapeHtml(record.mint)}">Edit</button><button type="button" class="quiet-link danger-link" data-delete-token="${escapeHtml(record.mint)}">Delete</button></td></tr>`;
    }).join("") : `<tr><td colspan="7" class="no-signals">No entries in this list yet. Use “Add token” to create one.</td></tr>`;
    const registryInfo = {
      all: ["OFFLINE STARTER DATA · SEPARATE ASSET GROUPS", "Solana token library", "All bundled CSV registries + shared entries"],
      tokens: ["TOKEN REGISTRY · GENERAL TOKENS", "Solana token registry", "Databank/solana_token_registry.csv + shared entries"],
      memecoins: ["MEMECOINS · SEPARATE OFFLINE LIST", "Memecoin registry", "Databank/solana_memecoin_registry.csv + shared entries"],
      stablecoins: ["STABLECOINS · SEPARATE OFFLINE LIST", "Stablecoin registry", "Databank/solana_stablecoin_registry.csv + shared entries"],
      commodities: ["COMMODITIES · SEPARATE OFFLINE LIST", "Commodity registry", "Databank/solana_commodity_registry.csv + shared entries"],
      stocks: ["STOCKS · SEPARATE OFFLINE LIST", "Stock registry", "Databank/solana_stock_registry.csv + shared entries"]
    }[activeRegistryTab];
    $("#registry-eyebrow").textContent = registryInfo[0];
    $("#registry-title").textContent = registryInfo[1];
    $("#registry-source").textContent = registryInfo[2];
    filterTokenRegistry();
  }

  function visibleRegistryRecords() {
    return Array.from(state.tokenDatabase.values()).filter((record) => {
      if (hiddenTokenMints.has(record.mint.toLowerCase())) return false;
      return activeRegistryTab === "all" || registryTypeFor(record) === activeRegistryTab;
    });
  }

  function walletCell(wallet) {
    const address = wallet.address || "";
    const annotation = walletAnnotation(address);
    const label = annotation.displayName || wallet.label || compactAddress(address);
    const tags = walletTagMarkup(address);
    return `<div class="wallet-cell"><span class="wallet-avatar">${escapeHtml((address || "?").slice(0, 1).toUpperCase())}</span><span><span class="wallet-label">${solscanLink("account", address, label, "Open this wallet on Solscan")}</span>${tags}<span class="wallet-address">${solscanLink("account", address, compactAddress(address), "Open this wallet on Solscan")}</span></span></div>`;
  }

  function walletAnnotation(address) {
    return walletAnnotations.get(address) || { displayName: "", tags: [], notes: "" };
  }

  function walletDisplayName(wallet) {
    return walletAnnotation(wallet.address).displayName || wallet.label || compactAddress(wallet.address);
  }

  function walletTagMarkup(address) {
    const tags = walletAnnotation(address).tags || [];
    return tags.length ? `<span class="wallet-annotation-tags">${tags.map((tag) => `<span>${escapeHtml(tag)}</span>`).join("")}</span>` : "";
  }

  function roleDisplayLabel(role) {
    const labels = {
      "Swap / LP clue": "Swap or liquidity activity",
      "Accumulator clue": "More received than sent",
      "Distributor clue": "More sent than received",
      "Active trader clue": "Both received and sent",
      "Receive-heavy clue": "Incoming activity only",
      "Send-heavy clue": "Outgoing activity only",
      Unclassified: "No clear pattern"
    };
    return labels[role] || role;
  }

  function roleChip(role) {
    const label = roleDisplayLabel(role);
    return `<span class="role-chip ${role === "Unclassified" ? "neutral" : ""}" title="Pattern inferred from the imported rows; it does not identify the wallet owner.">${escapeHtml(label)}</span>`;
  }

  function walletReviewStatus(wallet) {
    const relatedChecks = state.reviewQueue.filter((item) => item.wallet === wallet.address).length;
    if (relatedChecks) return {
      kind: "needs-review",
      label: "Review clue",
      explanation: `${relatedChecks} follow-up check${relatedChecks === 1 ? "" : "s"} is linked to this wallet in the imported rows.`
    };
    if (wallet.items.length < 3 || wallet.counterparties === 0) return {
      kind: "limited",
      label: "Limited evidence",
      explanation: `Only ${wallet.items.length} activity row${wallet.items.length === 1 ? "" : "s"} and ${wallet.counterparties} named counterpart${wallet.counterparties === 1 ? "y" : "ies"} appear in this import.`
    };
    return {
      kind: "no-alert",
      label: "No rule triggered",
      explanation: "No configured wallet follow-up rule matched these rows. This is not a safety assessment."
    };
  }

  function walletStatusChip(wallet) {
    const status = walletReviewStatus(wallet);
    return `<span class="wallet-status ${status.kind}" title="${escapeHtml(status.explanation)}"><i aria-hidden="true"></i>${escapeHtml(status.label)}</span>`;
  }

  function walletRow(wallet) {
    return `<tr data-wallet-address="${escapeHtml(wallet.address)}"><td>${walletCell(wallet)}</td><td>${roleChip(wallet.role)}</td><td class="mono">${wallet.items.length}</td><td>${walletStatusChip(wallet)}</td><td><button class="quiet-link" data-copy="${escapeHtml(wallet.address)}" title="Copy wallet address">Copy</button></td></tr>`;
  }

  function renderWalletCohort() {
    const availableWallets = new Set(state.wallets.map((wallet) => wallet.address));
    selectedWalletAddresses = new Set(Array.from(selectedWalletAddresses).filter((address) => availableWallets.has(address)));
    $$("#wallet-table-rows [data-select-wallet]").forEach((checkbox) => {
      checkbox.checked = selectedWalletAddresses.has(checkbox.dataset.selectWallet);
    });
    updateWalletSelectionControls();

    const selected = state.wallets.filter((wallet) => selectedWalletAddresses.has(wallet.address));
    const panel = $("#wallet-cohort-panel");
    panel.hidden = selected.length < 2;
    if (selected.length < 2) {
      panel.innerHTML = "";
      return;
    }

    const selectedAddresses = new Set(selected.map((wallet) => wallet.address));
    const links = state.links.filter((link) => selectedAddresses.has(link.a) && selectedAddresses.has(link.b));
    const sharedSignatures = new Set(links.flatMap((link) => link.tx));
    const namedCounterparties = new Set(links.flatMap((link) => link.counterparties));
    const assets = new Map();
    state.entries.filter((item) => selectedAddresses.has(item.wallet)).forEach((item) => {
      const label = String(item.assetLabel || "").trim();
      if (!item.mint && (!label || /^(unknown|unknown asset|n\/a|none|unidentified asset)$/i.test(label))) return;
      const key = item.mint ? item.mint.toLowerCase() : label.toLowerCase();
      if (key && !assets.has(key)) assets.set(key, { label: label || compactAddress(item.mint), mint: item.mint || "" });
    });
    const totalRows = selected.reduce((total, wallet) => total + wallet.items.length, 0);
    const reviewCount = state.reviewQueue.filter((item) => selectedAddresses.has(item.wallet)).length;
    const summaryCards = [
      ["SELECTED WALLETS", selected.length],
      ["DEDUPED ROWS", totalRows],
      ["OBSERVED LINKS", links.length],
      ["SHARED SIGNATURES", sharedSignatures.size],
      ["FOLLOW-UP CHECKS", reviewCount],
      ["DISTINCT ASSETS", assets.size]
    ].map(([label, count]) => `<div><span>${label}</span><strong>${formatNumber(count, 0)}</strong></div>`).join("");
    const walletRows = selected.map((wallet) => {
      const status = walletReviewStatus(wallet);
      const pairLinks = links.filter((link) => link.a === wallet.address || link.b === wallet.address).length;
      return `<tr><td>${walletCell(wallet)}</td><td>${roleChip(wallet.role)}</td><td class="mono">${wallet.incoming}</td><td class="mono">${wallet.outgoing}</td><td class="mono">${wallet.items.length}</td><td class="mono">${pairLinks}</td><td>${walletStatusChip(wallet)}</td><td><button type="button" class="quiet-link" data-open-wallet="${escapeHtml(wallet.address)}">Open wallet</button><button type="button" class="quiet-link" data-edit-wallet="${escapeHtml(wallet.address)}">Edit</button></td></tr>`;
    }).join("");
    panel.innerHTML = `<div class="wallet-cohort-heading"><div><div class="eyebrow">ADVANCED WORKSPACE · SELECTED COHORT</div><h2>Selected wallet comparison</h2><p>Compare imported activity and explicit links across these wallets. A shared signature or counterparty reference does not establish common ownership.</p></div><div class="wallet-cohort-actions"><button type="button" class="button button-secondary" id="view-selected-activity">View selected activity</button><button type="button" class="button button-secondary" id="export-wallet-cohort">Export selected evidence</button></div></div><div class="wallet-cohort-metrics">${summaryCards}</div><div class="wallet-cohort-table-scroll"><table><thead><tr><th>WALLET</th><th>ACTIVITY PATTERN</th><th>IN</th><th>OUT</th><th>DEDUPED ROWS</th><th>SELECTED LINKS</th><th>REVIEW STATUS</th><th>ACTIONS</th></tr></thead><tbody>${walletRows}</tbody></table></div><p class="wallet-cohort-footnote">${sharedSignatures.size} distinct transaction signature${sharedSignatures.size === 1 ? "" : "s"} and ${namedCounterparties.size} named counterparty reference${namedCounterparties.size === 1 ? "" : "s"} connect selected pairs in the loaded rows. Counts describe the import only; the export preserves the original and corrected versions of each included source row.</p>`;
  }

  function updateWalletSelectionControls() {
    const count = selectedWalletAddresses.size;
    const label = count === 1 ? "1 wallet selected" : `${count} wallets selected`;
    $("#wallet-selection-count").textContent = count ? label : "Select wallets to compare";
    $("#clear-wallet-selection").disabled = count === 0;
    $("#select-visible-wallets").disabled = !$$('#wallet-table-rows tr[data-wallet-search]:not([hidden])').length;
    updateTransactionScopeControls();
  }

  function updateTransactionScopeControls() {
    const scope = $("#transactions-selected-only");
    if (!scope) return;
    const count = selectedWalletAddresses.size;
    scope.disabled = count === 0;
    if (!count) scope.checked = false;
    $("#transaction-selected-wallet-count").textContent = count
      ? `${count} selected`
      : "0 selected";
  }

  function saveWalletSelection(nextSelection) {
    const previous = selectedWalletAddresses;
    selectedWalletAddresses = new Set(nextSelection);
    renderWalletCohort();
    filterTransactions();
    if (persistCurrentSession()) return;

    selectedWalletAddresses = previous;
    const current = sessions.find((session) => session.id === currentSessionId);
    if (current) current.data = { ...(current.data || {}), selectedWalletAddresses: Array.from(previous) };
    renderWalletCohort();
    filterTransactions();
  }

  function renderWalletTabs() {
    const tabs = $("#wallet-tabs");
    const selectedWalletExists = state.wallets.some((wallet) => wallet.address === activeWalletTab);
    if (activeWalletTab !== "all" && !selectedWalletExists) activeWalletTab = "all";
    tabs.hidden = !state.wallets.length;
    tabs.innerHTML = [
      `<button type="button" class="wallet-tab ${activeWalletTab === "all" ? "active" : ""}" role="tab" aria-selected="${activeWalletTab === "all"}" aria-controls="wallet-tab-panel" tabindex="${activeWalletTab === "all" ? "0" : "-1"}" data-wallet-tab="all">All wallets <span>${state.wallets.length}</span></button>`,
      ...state.wallets.map((wallet) => {
        const selected = wallet.address === activeWalletTab;
        const label = walletDisplayName(wallet);
        return `<button type="button" class="wallet-tab ${selected ? "active" : ""}" role="tab" aria-selected="${selected}" aria-controls="wallet-tab-panel" tabindex="${selected ? "0" : "-1"}" data-wallet-tab="${escapeHtml(wallet.address)}" title="${escapeHtml(wallet.address)}">${escapeHtml(label)} <span>${wallet.items.length}</span></button>`;
      })
    ].join("");
  }

  function renderWalletTabSummary() {
    const summary = $("#wallet-tab-summary");
    const wallet = state.wallets.find((item) => item.address === activeWalletTab);
    summary.hidden = !wallet;
    if (!wallet) {
      summary.innerHTML = "";
      delete summary.dataset.walletAddress;
      return;
    }
    summary.dataset.walletAddress = wallet.address;

    const related = state.links.filter((link) => link.a === wallet.address || link.b === wallet.address);
    const relatedRows = related.map((link) => {
      const address = link.a === wallet.address ? link.b : link.a;
      const otherWallet = state.wallets.find((item) => item.address === address);
      const evidence = [];
      if (link.tx.length) evidence.push(`${link.tx.length} shared transaction signature${link.tx.length === 1 ? "" : "s"}`);
      if (link.counterparties.length) evidence.push(`${link.counterparties.length} counterparty reference${link.counterparties.length === 1 ? "" : "s"}`);
      return `<div class="wallet-related-row" data-context-kind="wallet" data-context-wallet="${escapeHtml(address)}"><div><strong>${solscanLink("account", address, otherWallet ? walletDisplayName(otherWallet) : compactAddress(address), "Open this wallet on Solscan")}</strong><span>${escapeHtml(evidence.join(" · "))}</span></div><button type="button" class="quiet-link" data-wallet-tab-target="${escapeHtml(address)}">Open wallet tab →</button></div>`;
    }).join("");
    const connectionSummary = relatedRows
      ? `<div class="wallet-related-list"><h3>Connected wallets in this session</h3>${relatedRows}</div>`
      : `<div class="wallet-related-empty">No direct link to another loaded wallet was found in the imported rows. Partial exports can miss activity.</div>`;
    const status = walletReviewStatus(wallet);
    const annotation = walletAnnotation(wallet.address);
    const annotationNotes = annotation.notes ? `<p class="wallet-annotation-note">${escapeHtml(annotation.notes)}</p>` : "";
    summary.innerHTML = `<div class="wallet-selected-heading"><div><div class="eyebrow">SELECTED WALLET · SESSION EVIDENCE</div><h2>${solscanLink("account", wallet.address, walletDisplayName(wallet), "Open this wallet on Solscan")}</h2><div class="wallet-selected-tags">${walletTagMarkup(wallet.address)}</div></div>${walletStatusChip(wallet)}</div><div class="wallet-selected-facts">${roleChip(wallet.role)}<span>${wallet.items.length} activity row${wallet.items.length === 1 ? "" : "s"}</span><span>${wallet.incoming} incoming · ${wallet.outgoing} outgoing</span><span>${wallet.counterparties} named counterpart${wallet.counterparties === 1 ? "y" : "ies"}</span></div><p class="wallet-selected-note">${escapeHtml(status.explanation)} Connections below are checked across all wallets in this investigation session.</p>${annotationNotes}<div class="wallet-tab-actions"><button type="button" class="quiet-link" data-edit-wallet="${escapeHtml(wallet.address)}">Edit name, tags, or notes</button><button type="button" class="quiet-link" data-wallet-transactions="${escapeHtml(wallet.address)}">View this wallet's transactions →</button></div>${connectionSummary}`;
  }

  function walletDetailRow(wallet) {
    const annotation = walletAnnotation(wallet.address);
    const search = [wallet.address, wallet.label, annotation.displayName, ...(annotation.tags || []), annotation.notes].join(" ").toLowerCase();
    const checked = selectedWalletAddresses.has(wallet.address) ? "checked" : "";
    return `<tr data-wallet-address="${escapeHtml(wallet.address)}" data-wallet-search="${escapeHtml(search)}"><td class="advanced-only select-column"><input type="checkbox" data-select-wallet="${escapeHtml(wallet.address)}" aria-label="Select ${escapeHtml(walletDisplayName(wallet))} for comparison" ${checked}></td><td>${walletCell(wallet)}</td><td>${roleChip(wallet.role)}</td><td class="mono positive">${wallet.incoming}</td><td class="mono negative">${wallet.outgoing}</td><td class="mono">${wallet.counterparties}</td><td class="mono">${wallet.items.length}</td><td>${walletStatusChip(wallet)}</td><td><button type="button" class="quiet-link" data-edit-wallet="${escapeHtml(wallet.address)}">Edit</button></td></tr>`;
  }

  function graphTokenKey(item) {
    const mint = String(item.mint || "").trim();
    const validMint = Boolean(solscanUrl("token", mint));
    const label = String(item.assetLabel || item.token || (validMint ? "" : mint)).trim();
    if (!validMint && (!label || /^(unknown|unknown asset|n\/a|none|unidentified asset)$/i.test(label))) return "";
    return validMint ? `token:${mint.toLowerCase()}` : `asset:${label.toLowerCase()}`;
  }

  function walletCsvAddresses() {
    return new Set(state.activities
      .map((item) => String(applyRowCorrection(item).wallet || "").trim())
      .filter(Boolean));
  }

  function collectGraphEntities() {
    const uploadedAddresses = walletCsvAddresses();
    const wallets = state.wallets.map((wallet) => {
      const flagCount = state.reviewQueue.filter((item) => item.wallet === wallet.address).length;
      return {
        key: `wallet:${wallet.address}`,
        type: "wallet",
        id: wallet.address,
        label: walletDisplayName(wallet),
        subtitle: compactAddress(wallet.address),
        flagCount,
        rowCount: wallet.items.length,
        value: wallet,
        searchText: `${wallet.address} ${walletDisplayName(wallet)} ${walletAnnotation(wallet.address).tags.join(" ")}`.toLowerCase()
      };
    });
    const tokensByKey = new Map();
    state.entries.forEach((item) => {
      const key = graphTokenKey(item);
      if (!key) return;
      if (!tokensByKey.has(key)) {
        const validMint = key.startsWith("token:");
        const record = validMint ? state.tokenDatabase.get(item.mint.toLowerCase()) : null;
        const mint = validMint ? item.mint : "";
        const label = record?.symbol || record?.name || item.assetLabel || item.token || item.mint || "Token";
        const subjects = [label, record?.symbol, record?.name, record?.mint ? compactAddress(record.mint) : ""]
          .filter(Boolean).map((value) => String(value).toLowerCase());
        const flagCount = state.reviewQueue.filter((review) =>
          /token/i.test(review.category) && subjects.includes(String(review.subject || "").toLowerCase())).length;
        tokensByKey.set(key, {
          key,
          type: "token",
          id: mint || label,
          mint,
          label,
          subtitle: mint ? compactAddress(mint) : "Mint not included in CSV",
          flagCount,
          rowCount: 0,
          sourceRowId: "",
          sourceTx: "",
          sourceWallet: "",
          wallets: new Set(),
          value: record || null,
          searchText: `${label} ${item.mint || ""} ${record?.category || ""}`.toLowerCase()
        });
      }
      const token = tokensByKey.get(key);
      token.rowCount += 1;
      const walletAddress = String(item.wallet || "").trim();
      if (walletAddress && (item.source !== "token" || uploadedAddresses.has(walletAddress))) {
        token.wallets.add(walletAddress);
      }
      if (!token.sourceRowId) token.sourceRowId = item.sourceRowIds?.find(Boolean) || item.rowId || "";
      if (!token.sourceTx) token.sourceTx = item.tx || "";
      if (!token.sourceWallet) token.sourceWallet = item.wallet || "";
    });
    return [...wallets, ...Array.from(tokensByKey.values()).map((token) => ({ ...token, wallets: Array.from(token.wallets) }))];
  }

  function graphDefaultPosition(entity, entities, width) {
    const group = entities.filter((item) => item.type === entity.type);
    const index = group.findIndex((item) => item.key === entity.key);
    const columns = entity.type === "wallet" ? 7 : 5;
    const column = index % columns;
    const row = Math.floor(index / columns);
    const xStart = entity.type === "wallet" ? 70 : 690;
    const xEnd = entity.type === "wallet" ? 580 : width - 35;
    return {
      x: columns === 1 ? (xStart + xEnd) / 2 : xStart + (xEnd - xStart) * column / (columns - 1),
      y: 70 + row * 80
    };
  }

  function graphNodeRadius(entity) {
    if (entity.type === "wallet") return entity.flagCount ? Math.min(32, 14 + entity.flagCount * 4) : 10;
    return entity.flagCount ? Math.min(25, 12 + entity.flagCount * 3) : 9;
  }

  function selectGraphEntity(key) {
    selectedGraphKey = key;
    $$("#network-graph .graph-node").forEach((node) => {
      node.classList.toggle("selected", node.dataset.graphKey === key);
    });
    renderGraphNodeDetails(graphEntities.find((entity) => entity.key === key) || null);
  }

  function graphPointFromEvent(svg, event) {
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const mapped = point.matrixTransform(svg.getScreenCTM().inverse());
    return { x: mapped.x, y: mapped.y };
  }

  function graphTransformPoint(node) {
    const match = /translate\(([-\d.]+)\s+([-\d.]+)\)/.exec(node.getAttribute("transform") || "");
    return match ? { x: Number(match[1]), y: Number(match[2]) } : { x: 0, y: 0 };
  }

  function updateGraphEdges(svg) {
    const points = new Map(Array.from(svg.querySelectorAll(".graph-node"), (node) => [node.dataset.graphKey, graphTransformPoint(node)]));
    svg.querySelectorAll(".graph-edge").forEach((edge) => {
      const from = points.get(edge.dataset.edgeFrom);
      const to = points.get(edge.dataset.edgeTo);
      if (!from || !to) return;
      edge.setAttribute("x1", String(from.x));
      edge.setAttribute("y1", String(from.y));
      edge.setAttribute("x2", String(to.x));
      edge.setAttribute("y2", String(to.y));
    });
  }

  function startGraphDrag(event) {
    if (event.button !== 0) return;
    const node = event.target.closest(".graph-node");
    const graph = $("#network-graph");
    const svg = graph.querySelector("svg");
    if (!node || !svg) return;
    event.preventDefault();
    graphDrag = { key: node.dataset.graphKey, node, start: graphPointFromEvent(svg, event), original: graphTransformPoint(node), moved: false };
    graph.setPointerCapture(event.pointerId);
  }

  function moveGraphNode(event) {
    if (!graphDrag) return;
    const svg = $("#network-graph svg");
    if (!svg) return;
    const view = svg.viewBox.baseVal;
    const pointer = graphPointFromEvent(svg, event);
    const x = Math.max(24, Math.min(view.width - 24, graphDrag.original.x + pointer.x - graphDrag.start.x));
    const y = Math.max(32, Math.min(view.height - 38, graphDrag.original.y + pointer.y - graphDrag.start.y));
    if (Math.abs(x - graphDrag.original.x) + Math.abs(y - graphDrag.original.y) > 3) graphDrag.moved = true;
    graphDrag.node.setAttribute("transform", `translate(${x} ${y})`);
    updateGraphEdges(svg);
    graphDrag.position = { x, y };
  }

  function finishGraphDrag(event) {
    if (!graphDrag) return;
    const drag = graphDrag;
    graphDrag = null;
    const graph = $("#network-graph");
    if (graph.hasPointerCapture(event.pointerId)) graph.releasePointerCapture(event.pointerId);
    if (!drag.moved || !drag.position) {
      if (!drag.moved) selectGraphEntity(drag.key);
      return;
    }
    suppressGraphClick = true;
    state.graphPositions[drag.key] = drag.position;
    if (!persistCurrentSession()) {
      state.graphPositions[drag.key] = drag.original;
      renderConnections();
      return;
    }
    window.setTimeout(() => { suppressGraphClick = false; }, 0);
  }

  function resetGraphLayout() {
    if (!currentSessionId) return;
    const previousPositions = state.graphPositions;
    state.graphPositions = {};
    renderConnections();
    if (!persistCurrentSession()) {
      state.graphPositions = previousPositions;
      renderConnections();
    }
  }

  function renderGraphNodeDetails(entity) {
    const panel = $("#graph-node-details");
    if (!entity) {
      panel.innerHTML = `<span>Select a bubble to inspect its evidence. Right-click for edit, copy, Solscan, tags, or export actions.</span>`;
      return;
    }
    const priority = entity.flagCount
      ? `${entity.flagCount} linked follow-up clue${entity.flagCount === 1 ? "" : "s"}`
      : "No linked follow-up clues";
    if (entity.type === "wallet") {
      const wallet = entity.value;
      const relatedTokens = graphEntities.filter((item) => item.type === "token" && item.wallets.includes(wallet.address));
      panel.innerHTML = `<div class="graph-detail-heading"><span class="graph-detail-kind">WALLET</span><strong>${escapeHtml(entity.label)}</strong><span class="mono">${escapeHtml(entity.subtitle)}</span></div><div class="graph-detail-facts"><span>${escapeHtml(priority)}</span><span>${wallet.items.length} activity rows</span><span>${wallet.counterparties} named counterpart${wallet.counterparties === 1 ? "y" : "ies"}</span><span>${relatedTokens.length} linked token${relatedTokens.length === 1 ? "" : "s"}</span></div><div class="graph-detail-actions"><button type="button" class="quiet-link" data-edit-wallet="${escapeHtml(wallet.address)}">Edit wallet name or tags</button><button type="button" class="quiet-link" data-wallet-transactions="${escapeHtml(wallet.address)}">View transactions</button></div><p class="graph-detail-note">Bubble size reflects linked review clues. It is a review priority, not a safety rating.</p>`;
      return;
    }
    const relatedWallets = entity.wallets.map((address) => {
      const wallet = state.wallets.find((item) => item.address === address);
      return wallet ? walletDisplayName(wallet) : compactAddress(address);
    });
    const mintLink = entity.mint
      ? solscanLink("token", entity.mint, entity.subtitle, "Open this token on Solscan")
      : "Mint not included in CSV";
    const editButton = entity.mint
      ? `<button type="button" class="quiet-link" data-edit-token="${escapeHtml(entity.mint)}">Edit token details</button>`
      : "";
    panel.innerHTML = `<div class="graph-detail-heading"><span class="graph-detail-kind">TOKEN</span><strong>${escapeHtml(entity.label)}</strong><span class="mono">${mintLink}</span></div><div class="graph-detail-facts"><span>${escapeHtml(priority)}</span><span>${entity.rowCount} activity rows</span><span>${entity.wallets.length} linked wallet${entity.wallets.length === 1 ? "" : "s"}</span></div><div class="graph-detail-actions">${editButton}</div><p class="graph-detail-note">${relatedWallets.length ? `Linked wallets: ${escapeHtml(relatedWallets.slice(0, 8).join(", "))}${relatedWallets.length > 8 ? ` and ${relatedWallets.length - 8} more` : ""}.` : "No wallet association was present in the imported rows."} Bubble size reflects linked review clues, not token safety.</p>`;
  }

  function renderConnections() {
    const list = $("#connection-list");
    const graph = $("#network-graph");
    const allEntities = collectGraphEntities();
    graphEntities = allEntities;
    const walletEntities = allEntities.filter((entity) => entity.type === "wallet");
    const tokenEntities = allEntities.filter((entity) => entity.type === "token");
    const uploadedAddresses = walletCsvAddresses();
    const tokenRelations = new Map();
    state.entries.forEach((item) => {
      const key = graphTokenKey(item);
      if (!key || !item.wallet) return;
      if (item.source === "token" && !uploadedAddresses.has(String(item.wallet).trim())) return;
      const relationKey = `${item.wallet}||${key}`;
      tokenRelations.set(relationKey, (tokenRelations.get(relationKey) || 0) + 1);
    });
    const edges = [
      ...state.links.map((link) => ({ from: `wallet:${link.a}`, to: `wallet:${link.b}`, type: "wallet" })),
      ...Array.from(tokenRelations, ([relationKey, rowCount]) => {
        const [address, tokenKey] = relationKey.split("||");
        return { from: `wallet:${address}`, to: tokenKey, type: "token", rowCount };
      })
    ];
    const search = $("#connection-search").value.trim().toLowerCase();
    const flaggedOnly = $("#connections-flagged-only").checked;
    const visibleEntities = allEntities.filter((entity) =>
      (!flaggedOnly || entity.flagCount > 0) && (!search || entity.searchText.includes(search)));
    const visibleKeys = new Set(visibleEntities.map((entity) => entity.key));
    const visibleEdges = edges.filter((edge) => visibleKeys.has(edge.from) && visibleKeys.has(edge.to));
    const relationCount = state.links.length + tokenRelations.size;
    $("#connection-summary").textContent = `${walletEntities.length} wallets, ${tokenEntities.length} tokens, ${relationCount} observed links`;
    if (!allEntities.length) {
      graph.innerHTML = `<div class="graph-empty">No wallet or token activity is loaded in this investigation. Import CSV files to build the map.</div>`;
      list.innerHTML = `<div class="no-signals">Import wallet or token CSV files to see relationships.</div>`;
      selectedGraphKey = "";
      renderGraphNodeDetails(null);
      return;
    }
    if (!visibleEntities.length) {
      graph.innerHTML = `<div class="graph-empty">No bubbles match these filters. Change the search or turn off Follow-up flags only.</div>`;
      renderGraphNodeDetails(null);
    } else {
      const width = 1120;
      const rows = Math.max(Math.ceil(walletEntities.length / 7), Math.ceil(tokenEntities.length / 5));
      const height = Math.max(560, rows * 80 + 110);
      const positions = new Map(allEntities.map((entity) => [
        entity.key,
        state.graphPositions[entity.key] || graphDefaultPosition(entity, allEntities, width)
      ]));
      const edgeMarkup = visibleEdges.map((edge) => {
        const a = positions.get(edge.from);
        const b = positions.get(edge.to);
        return `<line class="graph-edge ${edge.type === "token" ? "token-edge" : ""}" data-edge-from="${escapeHtml(edge.from)}" data-edge-to="${escapeHtml(edge.to)}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
      }).join("");
      const nodeMarkup = visibleEntities.map((entity) => {
        const point = positions.get(entity.key);
        const radius = graphNodeRadius(entity);
        const nodeClass = `${entity.type}-node${entity.flagCount ? " flagged" : ""}${selectedGraphKey === entity.key ? " selected" : ""}`;
        const contextAttrs = entity.type === "wallet"
          ? `data-context-kind="wallet" data-context-wallet="${escapeHtml(entity.id)}"`
          : entity.mint
            ? `data-context-kind="token" data-context-mint="${escapeHtml(entity.mint)}"`
            : `data-context-kind="token" data-context-row-id="${escapeHtml(entity.sourceRowId)}" data-context-wallet="${escapeHtml(entity.sourceWallet)}" data-context-tx="${escapeHtml(entity.sourceTx)}"`;
        const label = entity.type === "wallet" ? compactAddress(entity.id) : String(entity.label).slice(0, 14);
        const title = `${entity.type === "wallet" ? "Wallet" : "Token"}: ${entity.label}. ${entity.flagCount} linked follow-up clues. Drag to arrange.`;
        return `<g class="graph-node ${nodeClass}" data-graph-key="${escapeHtml(entity.key)}" ${contextAttrs} transform="translate(${point.x} ${point.y})" role="button" tabindex="0" aria-label="${escapeHtml(title)}"><title>${escapeHtml(title)}</title><circle r="${radius}"/><text y="${radius + 15}" text-anchor="middle">${escapeHtml(label)}</text></g>`;
      }).join("");
      graph.innerHTML = `<svg class="connection-map-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Interactive map of ${walletEntities.length} wallets and ${tokenEntities.length} tokens"><text class="graph-group-label" x="70" y="30">WALLETS</text><text class="graph-group-label" x="690" y="30">TOKENS</text>${edgeMarkup}${nodeMarkup}</svg>`;
      if (!visibleKeys.has(selectedGraphKey)) selectedGraphKey = "";
      renderGraphNodeDetails(allEntities.find((entity) => entity.key === selectedGraphKey) || null);
    }
    const relations = [
      ...state.links.map((link) => {
        const evidence = [];
        if (link.tx.length) evidence.push(`${link.tx.length} shared transaction signature${link.tx.length === 1 ? "" : "s"}`);
        if (link.counterparties.length) evidence.push(`${link.counterparties.length} named counterparty reference${link.counterparties.length === 1 ? "" : "s"}`);
        const a = state.wallets.find((wallet) => wallet.address === link.a);
        const b = state.wallets.find((wallet) => wallet.address === link.b);
        const label = `${a ? walletDisplayName(a) : compactAddress(link.a)} ↔ ${b ? walletDisplayName(b) : compactAddress(link.b)}`;
        return {
          key: `wallet:${link.a}`,
          kind: "wallet",
          label,
          detail: evidence.join(" · "),
          wallet: link.a,
          related: link.b,
          flagged: state.reviewQueue.some((item) => item.wallet === link.a || item.wallet === link.b),
          searchText: `${link.a} ${link.b} ${label} ${evidence.join(" ")}`.toLowerCase()
        };
      }),
      ...tokenEntities.filter((token) => token.wallets.length).map((token) => ({
        key: token.key,
        kind: "token",
        label: token.label,
        detail: `${token.wallets.length} linked wallet${token.wallets.length === 1 ? "" : "s"} · ${token.rowCount} activity rows`,
        mint: token.mint,
        rowId: token.sourceRowId,
        tx: token.sourceTx,
        wallet: token.sourceWallet,
        flagged: token.flagCount > 0,
        searchText: token.searchText
      }))
    ].filter((relation) => !search || relation.searchText.includes(search))
      .filter((relation) => !flaggedOnly || relation.flagged)
      .slice(0, 300);
    list.innerHTML = relations.length ? relations.map((relation) => {
      const contextAttrs = relation.kind === "wallet"
        ? `data-context-kind="wallet" data-context-wallet="${escapeHtml(relation.wallet)}" data-context-related="${escapeHtml(relation.related)}"`
        : relation.mint
          ? `data-context-kind="token" data-context-mint="${escapeHtml(relation.mint)}"`
          : `data-context-kind="token" data-context-row-id="${escapeHtml(relation.rowId || "")}" data-context-wallet="${escapeHtml(relation.wallet || "")}" data-context-tx="${escapeHtml(relation.tx || "")}"`;
      return `<button type="button" class="connection-item" data-select-graph-key="${escapeHtml(relation.key)}" ${contextAttrs}><span class="connection-pair">${escapeHtml(relation.label)}</span><span class="connection-evidence">${escapeHtml(relation.detail)}</span></button>`;
    }).join("") : `<div class="no-signals">No relationship rows match the current filters. Bubbles without links remain visible on the map.</div>`;
  }

  function renderToken() {
    const rows = state.tokenRows.map(applyRowCorrection).map(enrichEntry);
    $("#token-empty").classList.toggle("visible", !rows.length);
    $(".token-panel").hidden = !rows.length;
    if (!rows.length) {
      $("#token-summary-grid").innerHTML = "";
      $("#token-row-caption").textContent = "No token CSV loaded";
      $("#token-table-rows").innerHTML = "";
      return;
    }
    const tokenLabels = Array.from(new Set(rows.map((item) => item.assetLabel).filter(Boolean)));
    const uploadedAddresses = walletCsvAddresses();
    const matchedWallets = new Set(rows
      .map((item) => String(item.wallet || "").trim())
      .filter((address) => address && uploadedAddresses.has(address)));
    $("#token-summary-grid").innerHTML = [
      ["TOKEN LABELS / MINTS", tokenLabels.length],
      ["HOLDER ADDRESSES MATCHING WALLET CSVs", matchedWallets.size],
      ["ACTIVITY ROWS", rows.length]
    ].map(([label, value]) => `<div class="token-summary-card"><span>${label}</span><strong>${value}</strong></div>`).join("");
    $("#token-row-caption").textContent = `${rows.length} rows · ${state.tokenFile ? escapeHtml(state.tokenFile.name) : "token export"}${state.metadataCount ? ` · ${state.metadataCount} metadata entries` : ""}`;
    $("#token-table-rows").innerHTML = rows.slice(0, 500).map((item) => {
      const assetLink = item.mint
        ? solscanLink("token", item.mint, item.assetLabel, "Open this token on Solscan")
        : escapeHtml(item.assetLabel);
      const walletLink = solscanLink("account", item.wallet, compactAddress(item.wallet), "Open this wallet on Solscan");
      return `<tr data-context-kind="row" data-context-row-id="${escapeHtml(item.rowId)}" data-context-wallet="${escapeHtml(item.wallet)}" data-context-tx="${escapeHtml(item.tx)}" data-context-mint="${escapeHtml(item.mint)}"><td class="mono">${escapeHtml(item.timeLabel || "Unknown")}</td><td><span class="role-chip ${item.classification.confidence === "Low" ? "neutral" : ""}">${escapeHtml(item.classification.label)}</span></td><td>${assetLink}</td><td class="mono">${walletLink}</td><td class="mono">${escapeHtml(amountLabel(item))}</td><td class="mono">${item.decimals === null ? "Unknown" : `${item.decimals} (${escapeHtml(item.decimalsSource)})`}</td><td class="mono">${escapeHtml(item.source)}</td><td><button type="button" class="quiet-link advanced-only" data-edit-row="${escapeHtml(item.rowId)}">Edit row</button></td></tr>`;
    }).join("");
  }

  function reportClueDescription(item) {
    const subject = item.subject ? ` (${item.subject})` : "";
    switch (item.title) {
      case "High activity with few named counterparties":
        return "Many imported activity rows but only one or no named counterparties; missing CSV fields could explain this.";
      case "Raw token amount has unknown decimals":
        return "A raw token amount is missing its decimal setting, so its human-readable quantity is unknown.";
      case "Transfer asset is not identified":
        return "A row looks like a transfer, but the imported fields do not identify what asset moved.";
      case "Starter database includes a token risk flag":
        return `The supplied token list includes a risk flag${subject}; check the source and meaning of that label.`;
      case "Mutable token metadata has an update authority":
        return `The supplied token data says metadata can still be changed${subject}; check what the authority controls.`;
      case "Registry reports concentrated top-holder ownership":
        return `A supplied snapshot reports concentrated ownership${subject}; verify its date and which holders it counts.`;
      default:
        return item.detail;
    }
  }

  function reportActivityDescription(role) {
    const descriptions = {
      "Swap / LP clue": "Rows include swap- or liquidity-related labels",
      "Accumulator clue": "More incoming than outgoing rows",
      "Distributor clue": "More outgoing than incoming rows",
      "Active trader clue": "Both incoming and outgoing rows appear in similar amounts",
      "Receive-heavy clue": "More incoming than outgoing rows",
      "Send-heavy clue": "More outgoing than incoming rows"
    };
    return descriptions[role] || "";
  }

  function buildReportSummary() {
    const flaggedWallets = state.wallets.filter((wallet) => state.reviewQueue.some((item) => item.wallet === wallet.address));
    const flaggedAddresses = new Set(flaggedWallets.map((wallet) => wallet.address));
    const connectedAddresses = new Set(flaggedAddresses.size
      ? flaggedAddresses
      : state.wallets.map((wallet) => wallet.address));
    const adjacentWallets = new Map();
    state.links.forEach((link) => {
      if (!adjacentWallets.has(link.a)) adjacentWallets.set(link.a, []);
      if (!adjacentWallets.has(link.b)) adjacentWallets.set(link.b, []);
      adjacentWallets.get(link.a).push(link.b);
      adjacentWallets.get(link.b).push(link.a);
    });
    const pendingWallets = Array.from(connectedAddresses);
    for (let index = 0; index < pendingWallets.length; index++) {
      const neighbors = adjacentWallets.get(pendingWallets[index]) || [];
      neighbors.forEach((address) => {
        if (connectedAddresses.has(address)) return;
        connectedAddresses.add(address);
        pendingWallets.push(address);
      });
    }

    const connectedWallets = state.wallets.filter((wallet) => connectedAddresses.has(wallet.address));
    const connectedLinks = state.links.filter((link) => connectedAddresses.has(link.a) && connectedAddresses.has(link.b));
    const reviewItems = flaggedAddresses.size
      ? state.reviewQueue.filter((item) => !item.wallet || connectedAddresses.has(item.wallet))
      : state.reviewQueue;
    const assetsByKey = new Map();
    state.entries.forEach((item) => {
      if (state.wallets.length && !connectedAddresses.has(item.wallet)) return;
      const label = item.assetLabel && item.assetLabel !== "Unknown asset"
        ? item.assetLabel
        : item.mint ? compactAddress(item.mint) : "";
      if (!label) return;
      const key = item.mint ? `mint:${item.mint.toLowerCase()}` : `label:${label.toLowerCase()}`;
      if (!assetsByKey.has(key)) assetsByKey.set(key, { label, mint: item.mint || "" });
    });
    const assets = Array.from(assetsByKey.values()).sort((a, b) => a.label.localeCompare(b.label));
    const clueCounts = new Map();
    reviewItems.forEach((item) => {
      const description = reportClueDescription(item);
      if (description) clueCounts.set(description, (clueCounts.get(description) || 0) + 1);
    });
    const activityWallets = flaggedWallets.length ? flaggedWallets : connectedWallets;
    const activityCounts = new Map();
    activityWallets.forEach((wallet) => {
      const description = reportActivityDescription(wallet.role);
      if (description) activityCounts.set(description, (activityCounts.get(description) || 0) + 1);
    });
    const activityPatterns = Array.from(activityCounts, ([description, count]) => ({ description, count }))
      .sort((a, b) => b.count - a.count);
    const tokenFlags = reviewItems.filter((item) => item.category === "Token registry");
    const assetPreview = assets.slice(0, 4).map((asset) => asset.label).join(", ");
    const activityPreview = activityPatterns.slice(0, 2).map((item) => item.description.toLowerCase()).join(" and ");

    let narrative;
    if (flaggedWallets.length) {
      const linkText = connectedLinks.length
        ? `${connectedLinks.length} observed wallet link${connectedLinks.length === 1 ? "" : "s"} connect them within ${connectedWallets.length} loaded wallet${connectedWallets.length === 1 ? "" : "s"}.`
        : "The imported rows do not connect these wallets to another loaded wallet through a shared transaction signature or named counterparty.";
      const behaviorText = activityPreview ? `Their activity labels include ${activityPreview}.` : "";
      const assetText = assetPreview
        ? `Rows in these linked wallets mention ${assetPreview}${assets.length > 4 ? ` and ${assets.length - 4} more asset${assets.length - 4 === 1 ? "" : "s"}` : ""}.`
        : "No named asset was identified in the linked wallet rows.";
      narrative = `The imported files contain follow-up clues for ${flaggedWallets.length} of ${state.wallets.length} loaded wallets. ${linkText} ${behaviorText} ${assetText} This is a lead for checking whether the activity is related. It is not proof of shared ownership, coordination, or wrongdoing.`;
    } else if (state.wallets.length) {
      const linkText = connectedLinks.length
        ? `The files show ${connectedLinks.length} observable wallet link${connectedLinks.length === 1 ? "" : "s"} across the loaded wallets.`
        : "No direct links between loaded wallets were found in the imported rows.";
      narrative = `No loaded wallet matched the current follow-up rules. ${linkText} The imported rows mention ${assets.length} distinct asset${assets.length === 1 ? "" : "s"}. A rule not triggering is not proof that a wallet is safe.`;
    } else {
      narrative = "No wallet activity is available to compare yet. Import wallet CSVs to review behavior patterns and connections.";
    }

    return {
      flaggedWallets,
      connectedWallets,
      connectedLinks,
      reviewItems,
      clueCounts: Array.from(clueCounts, ([description, count]) => ({ description, count })),
      activityPatterns,
      assets,
      tokenFlags,
      narrative
    };
  }

  function renderReport() {
    const content = $("#report-content");
    const hasData = state.wallets.length || state.tokenRows.length;
    $("#export-report").disabled = !hasData;
    if (!hasData) {
      content.innerHTML = `<article class="report-section"><div class="eyebrow">NO FILES LOADED</div><h2>Start with your Solscan CSV exports</h2><p>This report will summarize wallet activity, links between loaded wallets, and token details found in the current investigation. It cannot determine who owns a wallet or whether an action was harmful.</p></article>`;
      return;
    }
    const summary = buildReportSummary();
    const dateRange = state.activities.concat(state.tokenRows).map(applyRowCorrection).map((row) => row.timestamp).filter(Boolean);
    const dateBounds = dateRange.reduce((bounds, time) => ({
      min: Math.min(bounds.min, time),
      max: Math.max(bounds.max, time)
    }), { min: Infinity, max: -Infinity });
    const dateText = dateRange.length ? `${new Date(dateBounds.min).toLocaleDateString()} – ${new Date(dateBounds.max).toLocaleDateString()}` : "Not available in imported rows";
    const reportWallets = [...state.wallets].sort((a, b) => {
      const priority = (wallet) => {
        if (summary.flaggedWallets.some((flagged) => flagged.address === wallet.address)) return 0;
        if (wallet.items.length < 3 || wallet.counterparties === 0) return 1;
        return 2;
      };
      return priority(a) - priority(b) || b.items.length - a.items.length;
    });
    const topWallets = reportWallets.slice(0, 5).map((wallet) => {
      const status = walletReviewStatus(wallet);
      const annotation = walletAnnotation(wallet.address);
      const tags = walletTagMarkup(wallet.address);
      const notes = annotation.notes ? `<p class="wallet-report-notes"><strong>Investigator notes:</strong> ${escapeHtml(annotation.notes)}</p>` : "";
      return `<article class="wallet-report-card" data-context-kind="wallet" data-context-wallet="${escapeHtml(wallet.address)}"><div class="wallet-report-head"><div><span class="wallet-address-label">${escapeHtml(walletDisplayName(wallet))}</span><strong class="mono">${escapeHtml(compactAddress(wallet.address))}</strong></div>${walletStatusChip(wallet)}</div>${tags}<div class="wallet-report-facts">${roleChip(wallet.role)}<span>${wallet.items.length} activity row${wallet.items.length === 1 ? "" : "s"}</span><span>${wallet.incoming} incoming · ${wallet.outgoing} outgoing</span><span>${wallet.counterparties} named ${wallet.counterparties === 1 ? "counterparty" : "counterparties"}</span></div><p>${escapeHtml(status.explanation)}</p>${notes}</article>`;
    }).join("") || `<p>No wallet activity detected.</p>`;
    const tokenText = state.tokenRows.length ? `${state.tokenRows.length} rows from ${escapeHtml(state.tokenFile ? state.tokenFile.name : "token CSV")}` : "No separate token CSV loaded.";
    const metadataText = state.metadataFile
      ? `${state.metadataCount} total entries · merged with ${escapeHtml(state.metadataFile.name)}`
      : `${state.metadataCount} entries across five bundled registries`;
    const classifications = new Map();
    state.entries.forEach((item) => classifications.set(item.classification.label, (classifications.get(item.classification.label) || 0) + 1));
    const classificationRows = Array.from(classifications, ([label, count]) => `<div class="report-row"><span>${escapeHtml(label)}</span><strong>${count} rows</strong></div>`).join("") || `<p>No transaction rows to classify.</p>`;
    const queueRows = summary.reviewItems.slice(0, 12).map((item) => `<li><strong>${escapeHtml(item.title)}</strong><p><strong>What this means:</strong> ${escapeHtml(reportClueDescription(item))}</p><p><strong>Next step:</strong> ${escapeHtml(item.next)}</p></li>`).join("") || "<li>No current follow-up rule matched these rows. That is not a safety verdict.</li>";
    const extraQueueNote = summary.reviewItems.length > 12
      ? `<p class="report-more-note">${summary.reviewItems.length - 12} more checks are available in the <button type="button" class="quiet-link" data-view="review">Review queue</button>.</p>`
      : "";
    const walletEntities = summary.connectedWallets.map((wallet) => {
      const flagged = summary.flaggedWallets.some((item) => item.address === wallet.address);
      const label = walletDisplayName(wallet);
      return `<li data-context-kind="wallet" data-context-wallet="${escapeHtml(wallet.address)}"><button type="button" class="report-entity-button" data-open-wallet="${escapeHtml(wallet.address)}" title="${escapeHtml(wallet.address)}">${escapeHtml(label)}</button><span class="report-entity-status">${flagged ? "Follow-up clue" : "Linked wallet"}</span></li>`;
    }).join("") || "<li>No loaded wallets are connected to the current clues.</li>";
    const assetEntities = summary.assets.map((asset) => `<li><span title="${escapeHtml(asset.mint || asset.label)}">${escapeHtml(asset.label)}</span>${asset.mint ? `<span class="report-entity-id">${escapeHtml(compactAddress(asset.mint))}</span>` : ""}</li>`).join("") || "<li>No named assets were identified in these rows.</li>";
    const tokenFlagRows = summary.tokenFlags.map((item) => `<li><strong>${escapeHtml(item.subject || item.title)}</strong><span>${escapeHtml(reportClueDescription(item))}</span></li>`).join("") || "<li>No supplied token-list flags were linked to this wallet group.</li>";
    const clueRows = summary.clueCounts.slice(0, 4).map((item) => `<li>${escapeHtml(item.description)} <span class="report-count">· ${item.count}</span></li>`).join("") || "<li>No current wallet or transaction follow-up clues.</li>";
    const moreClueNote = summary.clueCounts.length > 4 ? `<li>${summary.clueCounts.length - 4} other clue type${summary.clueCounts.length - 4 === 1 ? "" : "s"}; see the checks below.</li>` : "";
    const activityRows = summary.activityPatterns.slice(0, 4).map((item) => `<li>${escapeHtml(item.description)} <span class="report-count">· ${item.count} wallet${item.count === 1 ? "" : "s"}</span></li>`).join("") || "<li>No directional activity label is available.</li>";
    content.innerHTML = `
      <article class="report-summary" aria-labelledby="report-summary-title">
        <div class="report-summary-head"><div><div class="eyebrow">TOP-LINE SUMMARY · CURRENT FILES ONLY</div><h2 id="report-summary-title">What might these patterns mean?</h2></div><span class="report-summary-badge">Working hypothesis · not a verdict</span></div>
        <p class="report-summary-lede">${escapeHtml(summary.narrative)}</p>
        <div class="report-summary-stats"><div><strong>${summary.flaggedWallets.length}</strong><span>Wallets with follow-up clues</span></div><div><strong>${summary.connectedWallets.length}</strong><span>${summary.flaggedWallets.length ? "Wallets in connected groups" : "Wallets in this import"}</span></div><div><strong>${summary.connectedLinks.length}</strong><span>Observed wallet links</span></div><div><strong>${summary.assets.length}</strong><span>Assets in those wallet rows</span></div></div>
        <div class="report-summary-columns"><section><h3>Why it appeared</h3><ul>${clueRows}${moreClueNote}</ul></section><section><h3>Activity labels</h3><ul>${activityRows}</ul><p>These describe CSV directions and labels, not wallet owners or intent.</p></section></div>
        <details class="report-evidence-details"><summary>Show linked wallets, assets, and supplied token flags</summary><div class="report-evidence-grid"><section><h3>Wallets in the linked group</h3><ul class="report-entity-list">${walletEntities}</ul></section><section><h3>Assets mentioned in their rows</h3><ul class="report-entity-list">${assetEntities}</ul></section><section><h3>Token-list checks</h3><ul class="report-token-flags">${tokenFlagRows}</ul></section></div></details>
        <div class="report-summary-actions"><button type="button" class="button button-secondary" data-view="review">Open review checks</button><button type="button" class="button button-secondary" data-view="connections">View wallet connections</button></div>
        <p class="report-summary-caveat">A link means a shared transaction signature or an explicit counterparty address in loaded rows. It does not show common ownership or prove coordination. Assets listed here were observed in those rows; they are not automatically flagged.</p>
      </article>
      <article class="report-section report-disclaimer"><div class="report-header"><div><div class="eyebrow">READ THIS FIRST</div><h2>Clues are not conclusions</h2></div><div class="report-stamp">THEMIS<br>LOCAL DRAFT</div></div><p>This report can help you decide what to inspect next. It cannot confirm who controls a wallet, why a transaction happened, or whether activity was malicious. Verify important findings against the full transaction and independent sources.</p></article>
      <article class="report-section"><div class="eyebrow">WHAT WAS INCLUDED</div><h2>Imported evidence</h2><div class="report-row"><span>Wallets observed</span><strong>${state.wallets.length}</strong></div><div class="report-row"><span>Wallet CSV files</span><strong>${state.walletFiles.length}</strong></div><div class="report-row"><span>Wallet activity rows</span><strong>${state.activities.length}</strong></div><div class="report-row"><span>Token CSV</span><strong>${tokenText}</strong></div><div class="report-row"><span>Session-scoped row corrections</span><strong>${state.corrections.size}</strong></div><div class="report-row"><span>Offline token library</span><strong>${metadataText}</strong></div><div class="report-row"><span>Dates found in the files</span><strong>${escapeHtml(dateText)}</strong></div><div class="report-row"><span>Links between loaded wallets</span><strong>${state.links.length}</strong></div></article>
      <article class="report-section"><div class="eyebrow">TRANSACTIONS</div><h2>What the rows appear to show</h2>${classificationRows}<p>Themis uses the labels and identifiers available in each CSV row. A transaction can contain several instructions, so an export may not show enough detail to confirm exactly what happened.</p></article>
      <article class="report-section"><div class="eyebrow">WALLETS</div><h2>Wallets to review first</h2><p>Wallets with a configured follow-up clue are listed first. These patterns help prioritize manual checks; they are not safety ratings.</p>${topWallets}<p>Direction and activity labels come from the imported rows. Missing or incomplete rows can change them.</p></article>
      <article class="report-section"><div class="eyebrow">NEXT STEPS</div><h2>What to check next</h2><p>Each item explains which imported pattern triggered a check and suggests a way to verify it.</p><ul class="report-check-list">${queueRows}</ul>${extraQueueNote}<p>The checks are simple rules over imported data, not a risk score. A rule not triggering is not proof of safety.</p></article>
      <article class="report-section"><div class="eyebrow">LIMITS</div><h2>What this report cannot tell you</h2><ul><li>Themis reads your files on this device and does not fetch blockchain data in the background. Clicking a Solscan link opens that public identifier on Solscan and needs internet access.</li><li>Token quantities are converted only when the CSV or local library supplies decimals.</li><li>Transaction and activity labels are inferred from CSV fields; check full instructions for important conclusions.</li><li>Wallet links require a shared transaction signature or an explicit counterparty address in the loaded rows.</li><li>Prices and USD values are not used. Missing rows, labels, or time periods can change the patterns.</li><li>Investigation sessions are saved locally on this device and are not encrypted.</li></ul></article>`;
  }

  function filterWallets() {
    const query = ($("#wallet-search").value || "").trim().toLowerCase();
    const selectedWallet = state.wallets.find((wallet) => wallet.address === activeWalletTab);
    let visible = 0;
    $$("[data-wallet-search]").forEach((row) => {
      const matchesSearch = row.dataset.walletSearch.includes(query);
      const matchesTab = activeWalletTab === "all" || row.dataset.walletAddress === activeWalletTab;
      const match = matchesSearch && matchesTab;
      row.hidden = !match;
      if (match) visible++;
    });
    if (selectedWallet) {
      $("#wallet-table-caption").textContent = query
        ? `${visible} matching row${visible === 1 ? "" : "s"} · ${compactAddress(selectedWallet.address)}`
        : `${compactAddress(selectedWallet.address)} · ${selectedWallet.items.length} activity row${selectedWallet.items.length === 1 ? "" : "s"}`;
    } else if (query) {
      $("#wallet-table-caption").textContent = `${visible} matching wallet${visible === 1 ? "" : "s"}`;
    } else {
      $("#wallet-table-caption").textContent = state.wallets.length
        ? `${state.wallets.length} wallet${state.wallets.length === 1 ? "" : "s"} · ${state.activities.length} wallet rows`
        : "Import wallet CSVs to get started";
    }
    updateWalletSelectionControls();
  }

  function openWalletTab(address) {
    const walletExists = state.wallets.some((wallet) => wallet.address === address);
    activeWalletTab = walletExists ? address : "all";
    $("#wallet-search").value = walletExists ? "" : address;
    renderWalletTabs();
    renderWalletTabSummary();
    filterWallets();
    navigate("wallets");
  }

  function filterTransactions() {
    const query = ($("#transaction-search").value || "").trim().toLowerCase();
    const selectedOnly = $("#transactions-selected-only").checked && selectedWalletAddresses.size > 0;
    let visible = 0;
    $$("[data-transaction-search]").forEach((row) => {
      const matchesSearch = row.dataset.transactionSearch.includes(query);
      const matchesWallet = !selectedOnly
        || selectedWalletAddresses.has(row.dataset.transactionWallet)
        || selectedWalletAddresses.has(row.dataset.transactionCounterparty);
      const match = matchesSearch && matchesWallet;
      row.hidden = !match;
      if (match) visible++;
    });
    const scopeLabel = selectedOnly ? " involving selected wallets" : "";
    $("#transaction-table-caption").textContent = query
      ? `${visible} matching transaction row${visible === 1 ? "" : "s"}${scopeLabel}`
      : selectedOnly
        ? `${visible} deduplicated row${visible === 1 ? "" : "s"} involving selected wallets`
        : `${state.entries.length} deduplicated activity rows`;
  }

  function filterTokenRegistry() {
    const input = $("#registry-search");
    if (!input) return;
    const query = input.value.trim().toLowerCase();
    let visible = 0;
    $$("[data-registry-search]").forEach((row) => {
      const match = row.dataset.registrySearch.includes(query);
      row.hidden = !match;
      if (match) visible++;
    });
    const records = visibleRegistryRecords().length;
    const registryCountLabel = {
      all: "tokens",
      tokens: "tokens",
      memecoins: "memecoins",
      stablecoins: "stablecoins",
      commodities: "commodity tokens",
      stocks: "stock tokens"
    }[activeRegistryTab] || "tokens";
    $("#registry-summary").textContent = query
      ? `${visible} matching of ${records}`
      : `${records} ${registryCountLabel} · ${userTokenRecords.size} shared edits`;
  }

  function showNotice(message, kind = "info") {
    const notice = $("#app-notice");
    notice.textContent = message;
    notice.className = `app-notice ${kind}`;
    notice.hidden = false;
    window.clearTimeout(showNotice.timer);
    showNotice.timer = window.setTimeout(() => { notice.hidden = true; }, 6500);
  }

  function readStoredJson(key, fallback) {
    try {
      if (key === SESSION_STORAGE_KEY && window.themisStorage) {
        const stored = window.themisStorage.readSessions();
        if (stored && typeof stored === "object" && stored.error) throw new Error(stored.error);
        if (typeof stored === "string" && stored) return JSON.parse(stored);
      }
      const value = window.localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      localStorageReady = false;
      showNotice(`Could not read saved local data (${error.message}). Changes will remain only in memory.`, "error");
      return fallback;
    }
  }

  function writeStoredJson(key, value, label) {
    if (!localStorageReady) {
      showNotice(`${label} could not be saved because browser storage is unavailable.`, "error");
      return false;
    }
    try {
      if (key === SESSION_STORAGE_KEY && window.themisStorage) {
        const result = window.themisStorage.saveSessions(JSON.stringify(value));
        if (!result || !result.ok) throw new Error(result?.error || "The desktop session store did not confirm the save.");
        return true;
      }
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      showNotice(`${label} could not be saved locally (${error.message}). Free browser storage or export your data before continuing.`, "error");
      return false;
    }
  }

  function refreshTokenDatabase() {
    const records = new Map(registrySources.flatMap(([, , registry]) => Array.from(registry)));
    for (const [mint, record] of state.importedMetadata) {
      if (!hiddenTokenMints.has(mint)) records.set(mint, mergeNonEmpty(records.get(mint) || {}, record));
    }
    for (const [mint, record] of userTokenRecords) records.set(mint, record);
    state.tokenDatabase = new Map(Array.from(records).filter(([mint]) => !hiddenTokenMints.has(mint)));
    state.tokenMetadata = new Map(Array.from(bundledTokenMetadata).filter(([mint]) => !hiddenTokenMints.has(mint)));
    for (const [mint, record] of state.tokenDatabase) {
      state.tokenMetadata.set(mint, { mint: record.mint, decimals: record.decimals, symbol: record.symbol, name: record.name });
    }
    state.metadataCount = state.tokenDatabase.size;
  }

  function persistSharedCatalog() {
    return writeStoredJson(CATALOG_STORAGE_KEY, {
      records: Array.from(userTokenRecords.values()),
      hiddenMints: Array.from(hiddenTokenMints)
    }, "The shared token library");
  }

  function sessionDataSnapshot() {
    return {
      walletFiles: state.walletFiles,
      tokenFile: state.tokenFile,
      metadataFile: state.metadataFile,
      activities: state.activities,
      tokenRows: state.tokenRows,
      importedMetadata: Array.from(state.importedMetadata.values()),
      corrections: Array.from(state.corrections.entries()),
      selectedWalletAddresses: Array.from(selectedWalletAddresses).sort(),
      graphPositions: state.graphPositions
    };
  }

  function cloneSessionData(data) {
    return JSON.parse(JSON.stringify(data));
  }

  function persistSessions() {
    return writeStoredJson(SESSION_STORAGE_KEY, {
      activeSessionId: currentSessionId,
      sessions
    }, "Investigation sessions");
  }

  function persistCurrentSession() {
    const current = sessions.find((session) => session.id === currentSessionId);
    if (!current) return false;
    current.data = sessionDataSnapshot();
    current.updatedAt = new Date().toISOString();
    return persistSessions();
  }

  function updateSessionControls() {
    const select = $("#session-select");
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = sessions.length ? "Open a saved investigation..." : "No saved investigations";
    placeholder.selected = !currentSessionId;
    placeholder.disabled = true;
    select.appendChild(placeholder);
    sessions.forEach((session) => {
      const option = document.createElement("option");
      option.value = session.id;
      option.textContent = session.name;
      option.selected = session.id === currentSessionId;
      select.appendChild(option);
    });
    const active = sessions.find((session) => session.id === currentSessionId);
    select.value = currentSessionId || "";
    select.setAttribute("aria-label", active ? `Current investigation session: ${active.name}` : "Open a saved investigation");
    $("#session-storage-note").textContent = active
      ? "Auto-saved locally. Closing asks for confirmation. Not encrypted."
      : "Choose or start an investigation. Saved locally, not encrypted.";
    $("#session-delete").disabled = !active;
    $("#session-rename").disabled = !active;
    $("#clear-data").disabled = !active;
    ["#open-import", "#empty-import", "#wallet-import", "#token-import", "#token-import-empty", "#connection-search", "#connections-flagged-only", "#reset-graph-layout"].forEach((selector) => {
      const control = $(selector);
      if (control) control.disabled = !active;
    });
    $("#open-global-search").disabled = !active;
    $$(".nav-item[data-view]").forEach((button) => { button.disabled = !active; });
    renderStartSessionList();
  }

  function renderStartSessionList() {
    const list = $("#start-session-list");
    if (!list) return;
    list.innerHTML = sessions.length
      ? sessions.map((session) => `<button type="button" class="start-session-card" data-open-session="${escapeHtml(session.id)}"><span class="start-session-icon">◫</span><span class="start-session-copy"><strong>${escapeHtml(session.name)}</strong><small>Updated ${escapeHtml(formatTime(session.updatedAt))}</small></span><span class="start-session-open">Open <span aria-hidden="true">→</span></span></button>`).join("")
      : `<div class="start-session-empty"><strong>No saved investigations yet</strong><span>Start a new investigation to import wallet and token CSV files.</span></div>`;
  }

  function newSessionId() {
    return window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function emptySession(name) {
    return {
      id: newSessionId(),
      name,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      data: { walletFiles: [], tokenFile: null, metadataFile: null, activities: [], tokenRows: [], importedMetadata: [], corrections: [], selectedWalletAddresses: [], graphPositions: {} }
    };
  }

  function restoreSessionRows(rows, source) {
    return rows.map((row, index) => {
      const clean = withoutPriceFields(row);
      return {
        ...clean,
        rowId: clean.rowId || `legacy:${currentSessionId}:${source}:${index}`,
        sourceFile: clean.sourceFile || `${source} CSV`,
        sourceRow: clean.sourceRow || index + 2
      };
    });
  }

  function loadSession(session) {
    currentSessionId = session.id;
    activeWalletTab = "all";
    const data = session.data || {};
    state.walletFiles = Array.isArray(data.walletFiles) ? data.walletFiles : [];
    selectedWalletAddresses = new Set(Array.isArray(data.selectedWalletAddresses)
      ? data.selectedWalletAddresses.filter((address) => typeof address === "string")
      : []);
    state.tokenFile = data.tokenFile || null;
    state.metadataFile = data.metadataFile || null;
    state.activities = Array.isArray(data.activities) ? restoreSessionRows(data.activities, "wallet") : [];
    state.tokenRows = Array.isArray(data.tokenRows) ? restoreSessionRows(data.tokenRows, "token") : [];
    state.corrections = new Map((Array.isArray(data.corrections) ? data.corrections : [])
      .filter((entry) => Array.isArray(entry) && typeof entry[0] === "string" && entry[1] && typeof entry[1] === "object"));
    state.importedMetadata = new Map((Array.isArray(data.importedMetadata) ? data.importedMetadata : [])
      .filter((record) => record && record.mint)
      .map((record) => {
        const clean = withoutPriceFields(record);
        return [clean.mint.toLowerCase(), clean];
      }));
    state.graphPositions = data.graphPositions && typeof data.graphPositions === "object" && !Array.isArray(data.graphPositions)
      ? Object.fromEntries(Object.entries(data.graphPositions)
        .filter(([, point]) => point && Number.isFinite(point.x) && Number.isFinite(point.y))
        .map(([key, point]) => [key, { x: point.x, y: point.y }]))
      : {};
    selectedGraphKey = "";
    activeSessionBaseline = cloneSessionData(sessionDataSnapshot());
    refreshTokenDatabase();
    updateSessionControls();
    analyze();
  }

  function showUnselectedWorkspace() {
    currentSessionId = "";
    activeSessionBaseline = null;
    activeWalletTab = "all";
    selectedWalletAddresses = new Set();
    selectedGraphKey = "";
    state.walletFiles = [];
    state.tokenFile = null;
    state.metadataFile = null;
    state.activities = [];
    state.tokenRows = [];
    state.entries = [];
    state.wallets = [];
    state.links = [];
    state.signals = [];
    state.reviewQueue = [];
    state.corrections = new Map();
    state.importedMetadata = new Map();
    state.graphPositions = {};
    refreshTokenDatabase();
    updateSessionControls();
    analyze();
    navigate("start");
  }

  function initializeLocalWorkspace() {
    const savedMode = readStoredJson(WORKSPACE_MODE_KEY, "quick");
    workspaceMode = savedMode === "advanced" ? "advanced" : "quick";
    applyWorkspaceMode(workspaceMode, false);
    const savedAnnotations = readStoredJson(WALLET_ANNOTATIONS_KEY, []);
    if (Array.isArray(savedAnnotations)) {
      walletAnnotations = new Map(savedAnnotations.filter((entry) => Array.isArray(entry) && typeof entry[0] === "string" && entry[1] && typeof entry[1] === "object")
        .map(([address, value]) => [address, {
          displayName: String(value.displayName || ""),
          tags: Array.isArray(value.tags) ? value.tags.map((tag) => String(tag).trim()).filter(Boolean) : [],
          notes: String(value.notes || "")
        }]));
    }
    const savedCatalog = readStoredJson(CATALOG_STORAGE_KEY, null);
    if (savedCatalog && Array.isArray(savedCatalog.records) && Array.isArray(savedCatalog.hiddenMints)) {
      savedCatalog.records.filter((record) => record && record.mint && parseDecimals(record.decimals) !== null)
        .forEach((record) => {
          const clean = withoutPriceFields(record);
          userTokenRecords.set(clean.mint.toLowerCase(), clean);
        });
      savedCatalog.hiddenMints.filter((mint) => typeof mint === "string")
        .forEach((mint) => hiddenTokenMints.add(mint.toLowerCase()));
    }
    const storedDesktopSessions = window.themisStorage ? window.themisStorage.readSessions() : null;
    const savedSessions = readStoredJson(SESSION_STORAGE_KEY, null);
    if (savedSessions && Array.isArray(savedSessions.sessions)) {
      sessions = savedSessions.sessions.filter((session) => session && session.id && session.name);
      currentSessionId = "";
      if (window.themisStorage && storedDesktopSessions === null && sessions.length) {
        if (persistSessions()) {
          try {
            window.localStorage.removeItem(SESSION_STORAGE_KEY);
          } catch (error) {
            showNotice(`Sessions were moved to their folders, but the old browser copy could not be removed (${error.message}).`, "error");
          }
        }
      }
    }
    showUnselectedWorkspace();
  }

  function openSessionDialog(mode) {
    sessionDialogMode = mode;
    const current = sessions.find((session) => session.id === currentSessionId);
    $("#session-dialog-title").textContent = mode === "rename" ? "Rename investigation session" : "New investigation session";
    $("#session-save").textContent = mode === "rename" ? "Save name" : "Create session";
    $("#session-name").value = mode === "rename" && current ? current.name : "";
    $("#session-form-error").textContent = "";
    $("#session-dialog").showModal();
    $("#session-name").focus();
  }

  function requestSessionTransition(action) {
    if (!currentSessionId) {
      if (action.type === "create") openSessionDialog("create");
      else if (action.type === "switch") switchSession(action.sessionId);
      return;
    }
    pendingSessionAction = action;
    const messages = {
      create: "Save this investigation before starting another? Discard restores this session to the state it had when opened in this app run.",
      switch: "Save this investigation before switching? Discard restores it to the state it had when opened in this app run.",
      delete: "Save before ending this investigation? Discard restores its starting state before deletion. Deleting the session still requires confirmation.",
      clear: "Save before clearing this investigation? Discard restores its starting state before the clear confirmation."
    };
    $("#session-transition-title").textContent = "Save before continuing?";
    $("#session-transition-message").textContent = `${messages[action.type] || messages.switch} Shared wallet annotations and token-library edits remain global.`;
    $("#session-transition-dialog").showModal();
  }

  function restoreActiveSessionBaseline() {
    const current = sessions.find((session) => session.id === currentSessionId);
    if (!current || !activeSessionBaseline) return false;
    current.data = cloneSessionData(activeSessionBaseline);
    loadSession(current);
    return persistCurrentSession();
  }

  function continueSessionTransition(action) {
    if (action.type === "create") openSessionDialog("create");
    else if (action.type === "switch") switchSession(action.sessionId);
    else if (action.type === "delete") deleteCurrentSession();
    else if (action.type === "clear") clearData();
  }

  function resolveSessionTransition(choice) {
    const action = pendingSessionAction;
    if (!action) return;
    if (choice === "cancel") {
      pendingSessionAction = null;
      $("#session-transition-dialog").close();
      updateSessionControls();
      return;
    }
    if (choice === "save") {
      if (!persistCurrentSession()) return;
      activeSessionBaseline = cloneSessionData(sessionDataSnapshot());
    } else if (choice === "discard" && !restoreActiveSessionBaseline()) {
      return;
    }
    pendingSessionAction = null;
    $("#session-transition-dialog").close();
    continueSessionTransition(action);
  }

  function switchSession(sessionId) {
    const next = sessions.find((session) => session.id === sessionId);
    if (!next || next.id === currentSessionId) {
      updateSessionControls();
      return;
    }
    if (!currentSessionId) {
      loadSession(next);
      if (!persistCurrentSession()) {
        showUnselectedWorkspace();
        return;
      }
      navigate("overview");
      return;
    }
    const previous = sessions.find((session) => session.id === currentSessionId);
    loadSession(next);
    if (!persistCurrentSession() && previous) {
      loadSession(previous);
      updateSessionControls();
    }
  }

  function saveSessionForm(event) {
    event.preventDefault();
    const name = $("#session-name").value.trim();
    if (!name) {
      $("#session-form-error").textContent = "Enter a session name.";
      return;
    }
    if (sessionDialogMode === "rename") {
      const current = sessions.find((session) => session.id === currentSessionId);
      if (current) {
        const previousName = current.name;
        current.name = name;
        if (!persistCurrentSession()) {
          current.name = previousName;
          return;
        }
      }
    } else {
      if (currentSessionId && !persistCurrentSession()) return;
      const session = emptySession(name);
      const previousSession = sessions.find((item) => item.id === currentSessionId);
      sessions.push(session);
      loadSession(session);
      if (!persistCurrentSession()) {
        sessions = sessions.filter((item) => item.id !== session.id);
        if (previousSession) loadSession(previousSession);
        else showUnselectedWorkspace();
        return;
      }
    }
    updateSessionControls();
    $("#session-dialog").close();
    activeSessionBaseline = cloneSessionData(sessionDataSnapshot());
    navigate("overview");
    showNotice(sessionDialogMode === "rename" ? "Session renamed." : "New private session created.");
  }

  function deleteCurrentSession() {
    const current = sessions.find((session) => session.id === currentSessionId);
    if (!current || !window.confirm(`Delete “${current.name}” and its saved activity? This cannot be undone. Shared token-library edits will remain.`)) return;
    const previousSessions = sessions.slice();
    const previousSessionId = currentSessionId;
    sessions = sessions.filter((session) => session.id !== currentSessionId);
    currentSessionId = "";
    if (!persistSessions()) {
      sessions = previousSessions;
      loadSession(sessions.find((session) => session.id === previousSessionId));
      updateSessionControls();
      return;
    }
    showUnselectedWorkspace();
    showNotice("Session deleted. Shared token-library edits were kept.");
  }

  function openTokenEditor(mint = "") {
    const key = mint.toLowerCase();
    const record = mint ? state.tokenDatabase.get(key) : null;
    if (mint && !record && !solscanUrl("token", mint)) {
      showNotice("A valid mint address is required to add this token to the shared library.", "error");
      return;
    }
    $("#token-editor-title").textContent = record ? "Edit shared token" : mint ? "Add token to shared library" : "Add shared token";
    $("#token-edit-mint-original").value = record ? key : "";
    $("#token-edit-mint").value = record ? record.mint : mint;
    $("#token-edit-mint").disabled = Boolean(record);
    $("#token-edit-name").value = record ? record.name : "";
    $("#token-edit-symbol").value = record ? record.symbol : "";
    $("#token-edit-decimals").value = record ? record.decimals : "9";
    const defaultCategory = {
      memecoins: "memecoin",
      stablecoins: "stablecoin",
      commodities: "commodity",
      stocks: "stock"
    }[activeRegistryTab] || "custom";
    $("#token-edit-category").value = record ? record.category : defaultCategory;
    $("#token-edit-risk").value = record ? record.riskFlags : "";
    $("#token-form-error").textContent = "";
    $("#token-editor-dialog").showModal();
    $("#token-edit-name").focus();
  }

  function saveTokenForm(event) {
    event.preventDefault();
    const mint = $("#token-edit-mint").value.trim();
    const key = mint.toLowerCase();
    const originalKey = $("#token-edit-mint-original").value;
    const decimals = parseDecimals($("#token-edit-decimals").value);
    const name = $("#token-edit-name").value.trim();
    const symbol = $("#token-edit-symbol").value.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) || decimals === null || (!name && !symbol)) {
      $("#token-form-error").textContent = "Enter a 32–44 character Solana mint, a valid decimals value, and a token name or symbol.";
      return;
    }
    if (!originalKey && state.tokenDatabase.has(key)) {
      $("#token-form-error").textContent = "That mint is already in the library. Use Edit on its existing row.";
      return;
    }
    if (originalKey && originalKey !== key) {
      $("#token-form-error").textContent = "Mint addresses cannot be changed when editing an entry.";
      return;
    }
    const previous = originalKey
      ? userTokenRecords.get(originalKey) || registrySources.map(([, , records]) => records.get(originalKey)).find(Boolean) || {}
      : {};
    const category = $("#token-edit-category").value.trim() || "custom";
    const record = {
      ...previous,
      mint,
      symbol,
      name,
      decimals,
      chain: "solana",
      category,
      registryType: registryTypeFor({ category }),
      riskFlags: $("#token-edit-risk").value.trim(),
      dataSource: "Themis shared catalog",
      isMemecoin: registryTypeFor({ category }) === "memecoins"
    };
    userTokenRecords.set(key, record);
    hiddenTokenMints.delete(key);
    if (!persistSharedCatalog()) return;
    refreshTokenDatabase();
    analyze();
    $("#token-editor-dialog").close();
    showNotice(originalKey ? "Shared token details updated." : "Token added to the shared library.");
  }

  function deleteToken(mint) {
    const key = mint.toLowerCase();
    const record = state.tokenDatabase.get(key);
    if (!record || !window.confirm(`Remove ${record.symbol || record.name || compactAddress(mint)} from the shared library for all sessions?`)) return;
    userTokenRecords.delete(key);
    if (registrySources.some(([, , records]) => records.has(key))) hiddenTokenMints.add(key);
    else hiddenTokenMints.delete(key);
    if (!persistSharedCatalog()) return;
    refreshTokenDatabase();
    analyze();
    showNotice("Token removed from the shared library.");
  }

  function openWalletEditor(address) {
    const annotation = walletAnnotation(address);
    $("#wallet-edit-address").value = address;
    $("#wallet-edit-address-label").textContent = `${compactAddress(address)} · shared across sessions`;
    $("#wallet-edit-name").value = annotation.displayName || "";
    $("#wallet-edit-tags").value = (annotation.tags || []).join(", ");
    $("#wallet-edit-notes").value = annotation.notes || "";
    $("#wallet-form-error").textContent = "";
    $("#wallet-editor-dialog").showModal();
    $("#wallet-edit-name").focus();
  }

  function saveWalletEditor(event) {
    event.preventDefault();
    const address = $("#wallet-edit-address").value;
    if (!address) {
      $("#wallet-form-error").textContent = "The wallet address is missing.";
      return;
    }
    const tags = Array.from(new Set($("#wallet-edit-tags").value.split(",").map((tag) => tag.trim()).filter(Boolean)));
    const annotation = {
      displayName: $("#wallet-edit-name").value.trim(),
      tags,
      notes: $("#wallet-edit-notes").value.trim()
    };
    const previous = walletAnnotations.get(address);
    if (!annotation.displayName && !annotation.tags.length && !annotation.notes) walletAnnotations.delete(address);
    else walletAnnotations.set(address, annotation);
    if (!writeStoredJson(WALLET_ANNOTATIONS_KEY, Array.from(walletAnnotations.entries()), "Shared wallet notes")) {
      if (previous) walletAnnotations.set(address, previous);
      else walletAnnotations.delete(address);
      return;
    }
    render();
    $("#wallet-editor-dialog").close();
    showNotice("Wallet name, tags, and notes saved across sessions.");
  }

  function openRowEditor(rowId) {
    const original = [...state.activities, ...state.tokenRows].find((item) => item.rowId === rowId);
    if (!original) {
      showNotice("That source row is no longer available in this session.", "error");
      return;
    }
    const item = applyRowCorrection(original);
    $("#row-edit-id").value = rowId;
    $("#row-source-original").innerHTML = `<strong>Original evidence · ${escapeHtml(original.sourceFile || "CSV")} · row ${escapeHtml(original.sourceRow || "Unknown")}</strong><span>Wallet: ${escapeHtml(original.wallet || "Unknown")} · Transaction: ${escapeHtml(original.tx || "Unknown")} · Asset: ${escapeHtml(original.token || original.mint || "Unknown")} · Amount: ${escapeHtml(original.rawAmount ?? original.amount ?? "Unknown")}</span>${state.corrections.has(rowId) ? `<em>Session correction currently applied</em>` : ""}`;
    const values = {
      wallet: item.wallet,
      counterparty: item.counterparty,
      tx: item.tx,
      token: item.token,
      mint: item.mint,
      type: item.type,
      program: item.program,
      instruction: item.instruction,
      amount: item.amount,
      rawAmount: item.rawAmount,
      decimals: item.decimals,
      direction: item.direction,
      time: item.timeLabel
    };
    Object.entries(values).forEach(([key, value]) => {
      const inputKey = key === "time" ? "time" : key === "rawAmount" ? "raw-amount" : key;
      const input = $(`#row-edit-${inputKey}`);
      input.value = value === null || value === undefined ? "" : String(value);
    });
    $("#row-form-error").textContent = "";
    $("#row-editor-dialog").showModal();
    $("#row-edit-wallet").focus();
  }

  function saveRowCorrection(event) {
    event.preventDefault();
    const rowId = $("#row-edit-id").value;
    const wallet = $("#row-edit-wallet").value.trim();
    const amount = $("#row-edit-amount").value.trim();
    const rawAmount = $("#row-edit-raw-amount").value.trim();
    const decimals = $("#row-edit-decimals").value.trim();
    if (!wallet) {
      $("#row-form-error").textContent = "A wallet or owner value is required.";
      return;
    }
    if ((amount && numberValue(amount) === null) || (rawAmount && rawIntegerValue(rawAmount) === null) || (decimals && parseDecimals(decimals) === null)) {
      $("#row-form-error").textContent = "Check the amount, raw integer, and decimals fields. Decimals must be a whole number from 0 to 255.";
      return;
    }
    const previousCorrection = state.corrections.get(rowId);
    state.corrections.set(rowId, {
      wallet,
      counterparty: $("#row-edit-counterparty").value.trim(),
      tx: $("#row-edit-tx").value.trim(),
      token: $("#row-edit-token").value.trim(),
      mint: $("#row-edit-mint").value.trim(),
      type: $("#row-edit-type").value.trim(),
      program: $("#row-edit-program").value.trim(),
      instruction: $("#row-edit-instruction").value.trim(),
      amount,
      rawAmount,
      decimals,
      direction: $("#row-edit-direction").value,
      timeLabel: $("#row-edit-time").value.trim()
    });
    analyze();
    if (!persistCurrentSession()) {
      if (previousCorrection) state.corrections.set(rowId, previousCorrection);
      else state.corrections.delete(rowId);
      analyze();
      return;
    }
    $("#row-editor-dialog").close();
    showNotice("Correction saved for this session. Original CSV values were preserved.");
  }

  function restoreSourceRow() {
    const rowId = $("#row-edit-id").value;
    const previousCorrection = state.corrections.get(rowId);
    if (!previousCorrection) return;
    state.corrections.delete(rowId);
    analyze();
    if (!persistCurrentSession()) {
      state.corrections.set(rowId, previousCorrection);
      analyze();
      return;
    }
    $("#row-editor-dialog").close();
    showNotice("Original imported values restored for this row.");
  }

  function getContextTarget(element) {
    const walletControl = element.closest("[data-edit-wallet], [data-open-wallet], [data-wallet-tab-target], [data-wallet-transactions], [data-wallet-tab]");
    if (walletControl) {
      const address = walletControl.dataset.editWallet || walletControl.dataset.openWallet || walletControl.dataset.walletTabTarget
        || walletControl.dataset.walletTransactions || walletControl.dataset.walletTab;
      if (address && address !== "all") return { type: "wallet", address };
    }

    const walletRow = element.closest("#wallet-tab-summary[data-wallet-address], tr[data-wallet-address]");
    if (walletRow?.dataset.walletAddress) return { type: "wallet", address: walletRow.dataset.walletAddress };

    const contextElement = element.closest("[data-context-kind]");
    if (!contextElement) return null;
    const data = contextElement.dataset;
    const target = {
      type: data.contextKind,
      address: data.contextWallet || "",
      relatedAddress: data.contextRelated || "",
      rowId: data.contextRowId || "",
      tx: data.contextTx || "",
      mint: data.contextMint || ""
    };
    if (!target.rowId) target.rowId = contextElement.querySelector("[data-edit-row]")?.dataset.editRow || "";
    if (!target.tx) target.tx = contextElement.querySelector("[data-open-transaction]")?.dataset.openTransaction || "";
    return target.address || target.rowId || target.tx || target.mint ? target : null;
  }

  function contextCopyValue(target) {
    if (target.type === "wallet") return target.address;
    return target.tx || target.mint || target.address || target.relatedAddress;
  }

  function contextSolscanSpec(target) {
    const candidates = target.type === "wallet"
      ? [["account", target.address]]
      : target.type === "token"
        ? [["token", target.mint]]
        : target.type === "row"
          ? [["token", target.mint], ["transaction", target.tx], ["account", target.address]]
          : [["transaction", target.tx], ["token", target.mint], ["account", target.address]];
    return candidates.find(([kind, value]) => solscanUrl(kind, value)) || null;
  }

  function contextMenuActions(target) {
    const actions = [];
    if (target.rowId) actions.push(["edit", "Edit imported row"]);
    else if (target.type === "token" && target.mint) actions.push(["edit", state.tokenDatabase.has(target.mint.toLowerCase()) ? "Edit token details" : "Add token to library"]);
    else if (target.address) actions.push(["edit", "Edit wallet details"]);
    const copyValue = contextCopyValue(target);
    if (copyValue) actions.push(["copy", target.type === "wallet" ? "Copy wallet address" : target.tx ? "Copy transaction signature" : target.mint ? "Copy mint address" : "Copy address"]);
    const solscan = contextSolscanSpec(target);
    if (solscan) actions.push(["solscan", `Open ${solscan[0] === "transaction" ? "transaction" : solscan[0] === "token" ? "token" : "wallet"} on Solscan`]);
    if (target.address) actions.push(["tag", "Edit wallet tags"]);
    if (hasContextEvidence(target)) actions.push(["export", "Export selected evidence"]);
    return actions;
  }

  function openWorkspaceContextMenu(event) {
    if (event.target.closest("#workspace-context-menu")) {
      event.preventDefault();
      return;
    }
    if (event.target.closest("input, textarea, select, [contenteditable='true']")) return;
    const target = getContextTarget(event.target);
    const menu = $("#workspace-context-menu");
    if (!target) {
      menu.hidden = true;
      activeContextTarget = null;
      return;
    }
    const actions = contextMenuActions(target);
    if (!actions.length) return;
    event.preventDefault();
    activeContextTarget = target;
    menu.innerHTML = actions.map(([action, label]) => `<button type="button" role="menuitem" tabindex="-1" data-context-action="${action}">${escapeHtml(label)}</button>`).join("");
    menu.hidden = false;
    const left = Math.max(8, Math.min(event.clientX, window.innerWidth - 250));
    const top = Math.max(8, Math.min(event.clientY, window.innerHeight - actions.length * 38 - 20));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.querySelector("[role='menuitem']")?.focus();
  }

  function hideWorkspaceContextMenu() {
    $("#workspace-context-menu").hidden = true;
    activeContextTarget = null;
  }

  function contextEvidencePayload(target) {
    const sourceRows = [...state.activities, ...state.tokenRows];
    if (target.rowId) {
      const original = sourceRows.find((row) => row.rowId === target.rowId);
      return original ? {
        type: "imported-row",
        session: sessions.find((session) => session.id === currentSessionId)?.name || "",
        original: withoutPriceFields(original),
        corrected: withoutPriceFields(applyRowCorrection(original))
      } : null;
    }
    if (target.type === "token" && target.mint) {
      const token = state.tokenDatabase.get(target.mint.toLowerCase());
      return token ? { type: "token-library-entry", token: withoutPriceFields(token) } : null;
    }
    if (target.address) {
      const wallet = state.wallets.find((item) => item.address === target.address);
      const rows = sourceRows.filter((row) => row.wallet === target.address);
      return wallet || rows.length ? {
        type: "wallet",
        session: sessions.find((session) => session.id === currentSessionId)?.name || "",
        address: target.address,
        annotation: walletAnnotation(target.address),
        activityRows: rows.map((original) => ({
          original: withoutPriceFields(original),
          corrected: withoutPriceFields(applyRowCorrection(original))
        }))
      } : null;
    }
    if (target.tx) {
      const entries = state.entries.filter((item) => item.tx === target.tx);
      return entries.length ? { type: "transaction", signature: target.tx, entries } : null;
    }
    if (target.mint) {
      const token = state.tokenDatabase.get(target.mint.toLowerCase());
      return token ? { type: "token-library-entry", token: withoutPriceFields(token) } : null;
    }
    return null;
  }

  function hasContextEvidence(target) {
    const sourceRows = [...state.activities, ...state.tokenRows];
    if (target.rowId) return sourceRows.some((row) => row.rowId === target.rowId);
    if (target.type === "token" && target.mint) return state.tokenDatabase.has(target.mint.toLowerCase());
    if (target.address) {
      return state.wallets.some((wallet) => wallet.address === target.address)
        || sourceRows.some((row) => row.wallet === target.address);
    }
    if (target.tx) return state.entries.some((item) => item.tx === target.tx);
    if (target.mint) return state.tokenDatabase.has(target.mint.toLowerCase());
    return false;
  }

  function exportContextEvidence(target) {
    const payload = contextEvidencePayload(target);
    if (!payload) {
      showNotice("There is no loaded evidence available to export for this item.", "error");
      return;
    }
    const label = target.address || target.tx || target.mint || "item";
    const safeLabel = String(label).replace(/[^a-zA-Z0-9-]/g, "-").slice(0, 40);
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
    link.href = url;
    link.download = `themis-evidence-${safeLabel}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice("Selected evidence exported as a local JSON file.");
  }

  function exportWalletCohort() {
    const selected = state.wallets.filter((wallet) => selectedWalletAddresses.has(wallet.address));
    if (selected.length < 2) {
      showNotice("Select at least two loaded wallets to export a comparison.", "error");
      return;
    }

    const addresses = new Set(selected.map((wallet) => wallet.address));
    const sourceRows = [...state.activities, ...state.tokenRows]
      .filter((row) => addresses.has(row.wallet))
      .map((original) => ({
        original: withoutPriceFields(original),
        corrected: withoutPriceFields(applyRowCorrection(original))
      }));
    const links = state.links
      .filter((link) => addresses.has(link.a) && addresses.has(link.b))
      .map((link) => ({
        walletA: link.a,
        walletB: link.b,
        sharedTransactionSignatures: link.tx,
        namedCounterpartyReferences: link.counterparties
      }));
    const payload = {
      type: "themis-wallet-cohort-evidence",
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      investigation: sessions.find((session) => session.id === currentSessionId)?.name || "",
      interpretation: "This file packages user-selected wallet rows and direct links observed in the imported CSVs. It does not establish common ownership, coordination, intent, or wrongdoing.",
      wallets: selected.map((wallet) => ({
        address: wallet.address,
        displayName: walletDisplayName(wallet),
        annotation: walletAnnotation(wallet.address),
        activityPattern: roleDisplayLabel(wallet.role),
        activityRows: wallet.items.length,
        incomingRows: wallet.incoming,
        outgoingRows: wallet.outgoing,
        namedCounterparties: wallet.counterparties,
        reviewChecks: state.reviewQueue
          .filter((item) => item.wallet === wallet.address)
          .map(({ category, title, detail, next, tx }) => ({ category, title, detail, next, transactionSignature: tx || "" }))
      })),
      observedLinks: links,
      sourceRows
    };
    const fileName = `themis-wallet-cohort-${selected.length}-${new Date().toISOString().slice(0, 10)}.json`;
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice(`Exported ${sourceRows.length} original and corrected source-row pairs for ${selected.length} selected wallets.`);
  }

  async function handleContextAction(action) {
    const target = activeContextTarget;
    hideWorkspaceContextMenu();
    if (!target) return;
    if (action === "edit") {
      if (target.rowId) openRowEditor(target.rowId);
      else if (target.type === "token" && target.mint) openTokenEditor(target.mint);
      else if (target.address) openWalletEditor(target.address);
    } else if (action === "tag" && target.address) {
      openWalletEditor(target.address);
      $("#wallet-edit-tags").focus();
    } else if (action === "copy") {
      try {
        await navigator.clipboard.writeText(contextCopyValue(target));
        showNotice("Selected identifier copied.");
      } catch {
        showNotice("Clipboard access is unavailable in this browser.", "error");
      }
    } else if (action === "solscan") {
      const spec = contextSolscanSpec(target);
      if (!spec) return;
      const link = document.createElement("a");
      link.href = solscanUrl(spec[0], spec[1]);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } else if (action === "export") {
      exportContextEvidence(target);
    }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  }

  function openImport() {
    $("#import-error").hidden = true;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function updateSelectionStatus() {
    const walletFiles = Array.from(walletInput.files || []);
    const tokenFiles = Array.from(tokenInput.files || []);
    const metadataFiles = Array.from(metadataInput.files || []);
    $("#metadata-file-label").textContent = metadataFiles.length ? metadataFiles[0].name : "Choose token metadata";
    const walletText = walletFiles.length ? `${walletFiles.length} wallet CSV${walletFiles.length === 1 ? "" : "s"}` : "no wallet CSVs";
    const tokenText = tokenFiles.length ? " + token CSV selected" : "";
    const metadataText = metadataFiles.length ? " + token metadata selected" : "";
    $("#import-selection-status").textContent = `${walletText}${tokenText}${metadataText}`;
    $("#process-import").disabled = !walletFiles.length && !tokenFiles.length && !metadataFiles.length;
  }

  async function processImport() {
    const button = $("#process-import");
    const error = $("#import-error");
    button.disabled = true;
    button.textContent = "Reading files…";
    error.hidden = true;
    try {
      const newWalletFiles = [];
      const newActivities = [];
      for (const file of Array.from(walletInput.files || [])) {
        const rows = parseCsv(await file.text());
        const label = file.name.replace(/\.csv$/i, "");
        const normalized = normalizeRows(rows, file.name, "wallet");
        newWalletFiles.push({ name: file.name, label, count: normalized.length });
        newActivities.push(...normalized);
      }
      let tokenFile = state.tokenFile;
      let tokenRows = [];
      const selectedToken = Array.from(tokenInput.files || [])[0];
      if (selectedToken) {
        const rows = parseCsv(await selectedToken.text());
        tokenRows = normalizeRows(rows, selectedToken.name, "token");
        tokenFile = { name: selectedToken.name };
      }
      const selectedMetadata = Array.from(metadataInput.files || [])[0];
      let metadata = null;
      if (selectedMetadata) metadata = parseTokenMetadata(await selectedMetadata.text(), selectedMetadata.name);
      if (!newWalletFiles.length && !selectedToken && !selectedMetadata) throw new Error("Select at least one file to analyze.");
      state.walletFiles.push(...newWalletFiles);
      state.activities.push(...newActivities);
      if (selectedToken) {
        state.tokenRows.forEach((row) => state.corrections.delete(row.rowId));
        state.tokenFile = tokenFile;
        state.tokenRows = tokenRows;
      }
      if (selectedMetadata) {
        for (const [mint, record] of metadata) {
          state.importedMetadata.set(mint, mergeNonEmpty(state.importedMetadata.get(mint) || {}, record));
        }
        state.metadataFile = { name: selectedMetadata.name };
      }
      refreshTokenDatabase();
      analyze();
      persistCurrentSession();
      walletInput.value = "";
      tokenInput.value = "";
      metadataInput.value = "";
      updateSelectionStatus();
      if (typeof dialog.close === "function") dialog.close();
      navigate("overview");
    } catch (exception) {
      error.textContent = exception instanceof Error ? exception.message : "Could not read the selected CSV files.";
      error.hidden = false;
    } finally {
      button.innerHTML = 'Analyze selected files <span>→</span>';
      updateSelectionStatus();
    }
  }

  function navigate(viewName) {
    if (!currentSessionId && viewName !== "start") return;
    const label = ({ start: "Open or start an investigation", overview: "Overview", wallets: "Wallets", transactions: "Transactions", review: "Review queue", connections: "Connections", token: "Token activity", library: "Token library", report: "Investigation report" })[viewName] || "Overview";
    $$(".view").forEach((view) => view.classList.toggle("active", view.id === `view-${viewName}`));
    $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === viewName));
    if (["review", "connections", "token", "library", "report"].includes(viewName)) $("#navigation-tools").open = false;
    $("#breadcrumb-current").textContent = label;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyWorkspaceMode(mode, save = true) {
    workspaceMode = mode === "advanced" ? "advanced" : "quick";
    document.body.dataset.workspaceMode = workspaceMode;
    $("#navigation-tools").open = workspaceMode === "advanced" && !window.matchMedia("(max-width: 960px)").matches;
    $$(".workspace-mode-button").forEach((button) => {
      const selected = button.dataset.workspaceMode === workspaceMode;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (save) writeStoredJson(WORKSPACE_MODE_KEY, workspaceMode, "Workspace preferences");
  }

  function clearData() {
    if (!currentSessionId) return;
    if (!state.walletFiles.length && !state.tokenRows.length && !state.metadataFile && !state.importedMetadata.size) return;
    if (!window.confirm("Clear imported activity and session-specific metadata from this session? Other sessions and shared token-library edits will remain.")) return;
    const previousData = cloneSessionData(sessionDataSnapshot());
    state.walletFiles = [];
    state.tokenFile = null;
    state.activities = [];
    state.tokenRows = [];
    state.entries = [];
    state.wallets = [];
    state.links = [];
    state.signals = [];
    state.reviewQueue = [];
    state.corrections.clear();
    selectedWalletAddresses.clear();
    state.metadataFile = null;
    state.importedMetadata = new Map();
    refreshTokenDatabase();
    analyze();
    if (!persistCurrentSession()) {
      const current = sessions.find((session) => session.id === currentSessionId);
      if (current) {
        current.data = previousData;
        loadSession(current);
      }
      return;
    }
    activeSessionBaseline = cloneSessionData(sessionDataSnapshot());
    navigate("overview");
  }

  function exportReport() {
    const summary = buildReportSummary();
    const classificationCounts = new Map();
    state.entries.forEach((item) => classificationCounts.set(item.classification.label, (classificationCounts.get(item.classification.label) || 0) + 1));
    const plain = [
      "THEMIS: SOLANA WALLET INVESTIGATION",
      `Generated locally: ${new Date().toLocaleString()}`,
      "",
      "IMPORTANT: This is a descriptive summary of imported CSV data, not a security verdict. It cannot establish ownership, intent, coordination, or malicious activity.",
      "",
      "TOP-LINE WORKING HYPOTHESIS",
      summary.narrative,
      `Wallets with follow-up clues: ${summary.flaggedWallets.length}`,
      `Wallets in connected groups: ${summary.connectedWallets.length}`,
      `Observed wallet links in scope: ${summary.connectedLinks.length}`,
      `Assets mentioned in linked rows: ${summary.assets.length}`,
      "",
      "WHY THESE CLUES APPEARED",
      ...(summary.clueCounts.map((item) => `- ${item.description} (${item.count})`)),
      ...(summary.activityPatterns.map((item) => `- ${item.description}: ${item.count} wallet${item.count === 1 ? "" : "s"}`)),
      "",
      "WALLETS IN THE LINKED GROUPS",
      ...(summary.connectedWallets.map((wallet) => {
        const status = walletReviewStatus(wallet);
        const marker = summary.flaggedWallets.some((item) => item.address === wallet.address) ? "Follow-up clue" : "Linked wallet";
        const annotation = walletAnnotation(wallet.address);
        const tags = annotation.tags && annotation.tags.length ? ` | Tags: ${annotation.tags.join(", ")}` : "";
        const notes = annotation.notes ? ` | Notes: ${annotation.notes}` : "";
        return `- ${walletDisplayName(wallet)} (${compactAddress(wallet.address)})${tags}${notes} | ${marker} | ${roleDisplayLabel(wallet.role)} | ${status.explanation}`;
      })),
      "",
      "ASSETS SEEN IN THOSE WALLET ROWS",
      ...(summary.assets.map((asset) => `- ${asset.label}${asset.mint ? ` | ${asset.mint}` : ""}`)),
      "",
      "SUPPLIED TOKEN-LIST CHECKS",
      ...(summary.tokenFlags.map((item) => `- ${item.subject || item.title}: ${reportClueDescription(item)}`)),
      "",
      "SCOPE",
      `Wallets: ${state.wallets.length}`,
      `Wallet CSV files: ${state.walletFiles.length}`,
      `Wallet activity rows: ${state.activities.length}`,
      `Token CSV rows: ${state.tokenRows.length}`,
      `Session-scoped row corrections: ${state.corrections.size}`,
      `Local token metadata entries: ${state.metadataCount}`,
      `Observed linked pairs: ${state.links.length}`,
      "",
      "TRANSACTION CLASSIFICATIONS",
      ...Array.from(classificationCounts, ([label, count]) => `- ${label}: ${count}`),
      "",
      "WALLET OVERVIEW",
      ...state.wallets.map((wallet) => {
        const status = walletReviewStatus(wallet);
        const annotation = walletAnnotation(wallet.address);
        const tags = annotation.tags && annotation.tags.length ? ` | tags: ${annotation.tags.join(", ")}` : "";
        const notes = annotation.notes ? ` | notes: ${annotation.notes}` : "";
        return `- ${walletDisplayName(wallet)} (${compactAddress(wallet.address)})${tags}${notes} | ${roleDisplayLabel(wallet.role)} | ${wallet.items.length} rows | ${wallet.incoming} incoming / ${wallet.outgoing} outgoing | ${wallet.counterparties} named counterparties | ${status.label}: ${status.explanation}`;
      }),
      "",
      "REVIEW SIGNALS",
      ...state.signals.map((signal) => `- ${signal.title}: ${signal.detail}`),
      "",
      "NEXT CHECKS",
      ...summary.reviewItems.slice(0, 30).map((item) => `- ${item.title} | ${item.wallet ? compactAddress(item.wallet) : item.subject}${item.tx ? ` | ${compactAddress(item.tx)}` : ""}\n  In plain language: ${reportClueDescription(item)}\n  Suggested next step: ${item.next}`),
      "",
      "LIMITS",
      "- Analysis is local and CSV-only; no RPC or network lookup is performed.",
      "- Transaction classes and role labels are heuristics based on imported columns.",
      "- Raw token quantities are converted only when decimals are known.",
      "- Market prices and USD values are not used or displayed.",
      "- Connections require shared transaction IDs or explicit counterparty addresses.",
      "- Missing or incomplete rows can materially change these findings."
    ].join("\n");
    const blob = new Blob([plain], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    const reportUrl = URL.createObjectURL(blob);
    link.href = reportUrl;
    link.download = `themis-investigation-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(reportUrl), 1000);
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("#workspace-context-menu")) return;
    hideWorkspaceContextMenu();
    const nav = event.target.closest("[data-view]");
    if (nav) navigate(nav.dataset.view);
    if (event.target.closest("#start-new-investigation")) requestSessionTransition({ type: "create" });
    const openSession = event.target.closest("[data-open-session]");
    if (openSession) requestSessionTransition({ type: "switch", sessionId: openSession.dataset.openSession });
    if (event.target.closest("#select-visible-wallets")) {
      const next = new Set(selectedWalletAddresses);
      $$("#wallet-table-rows tr[data-wallet-search]:not([hidden]) [data-select-wallet]")
        .forEach((checkbox) => next.add(checkbox.dataset.selectWallet));
      saveWalletSelection(next);
    }
    if (event.target.closest("#clear-wallet-selection")) saveWalletSelection([]);
    if (event.target.closest("#export-wallet-cohort")) exportWalletCohort();
    if (event.target.closest("#view-selected-activity")) {
      $("#transactions-selected-only").checked = selectedWalletAddresses.size > 0;
      navigate("transactions");
      filterTransactions();
    }
    const graphSelection = event.target.closest("[data-select-graph-key]");
    if (graphSelection) selectGraphEntity(graphSelection.dataset.selectGraphKey);
    if (event.target.closest("#reset-graph-layout")) resetGraphLayout();
    const walletTab = event.target.closest("[data-wallet-tab]");
    if (walletTab) {
      activeWalletTab = walletTab.dataset.walletTab;
      renderWalletTabs();
      renderWalletTabSummary();
      filterWallets();
      $("#wallet-tabs [aria-selected='true']").focus();
    }
    const registryTab = event.target.closest("[data-registry-tab]");
    if (registryTab) {
      activeRegistryTab = registryTab.dataset.registryTab;
      $$(".library-tab").forEach((tab) => {
        const selected = tab === registryTab;
        tab.classList.toggle("active", selected);
        tab.setAttribute("aria-selected", String(selected));
      });
      renderTokenRegistry();
    }
    const goto = event.target.closest("[data-goto]");
    if (goto) navigate(goto.dataset.goto);
    if (event.target.closest("#open-global-search")) openGlobalSearch();
    const searchResult = event.target.closest("[data-global-search-result]");
    if (searchResult) openGlobalSearchResult(Number(searchResult.dataset.globalSearchResult));
    if (event.target.closest("#open-import, #empty-import, #wallet-import, #token-import, #token-import-empty")) openImport();
    if (event.target.closest("#session-create")) requestSessionTransition({ type: "create" });
    if (event.target.closest("#session-rename")) openSessionDialog("rename");
    if (event.target.closest("#session-delete")) requestSessionTransition({ type: "delete" });
    if (event.target.closest("#token-add")) openTokenEditor();
    if (event.target.closest("#clear-data")) requestSessionTransition({ type: "clear" });
    if (event.target.closest("#export-report")) exportReport();
    const editToken = event.target.closest("[data-edit-token]");
    if (editToken) openTokenEditor(editToken.dataset.editToken);
    const removeToken = event.target.closest("[data-delete-token]");
    if (removeToken) deleteToken(removeToken.dataset.deleteToken);
    const openTransaction = event.target.closest("[data-open-transaction]");
    if (openTransaction) {
      navigate("transactions");
      $("#transaction-search").value = openTransaction.dataset.openTransaction;
      filterTransactions();
    }
    const openWallet = event.target.closest("[data-open-wallet]");
    if (openWallet) openWalletTab(openWallet.dataset.openWallet);
    const editWallet = event.target.closest("[data-edit-wallet]");
    if (editWallet) openWalletEditor(editWallet.dataset.editWallet);
    const editRow = event.target.closest("[data-edit-row]");
    if (editRow) openRowEditor(editRow.dataset.editRow);
    const modeButton = event.target.closest("[data-workspace-mode]");
    if (modeButton) applyWorkspaceMode(modeButton.dataset.workspaceMode);
    const openWalletTabButton = event.target.closest("[data-wallet-tab-target]");
    if (openWalletTabButton) openWalletTab(openWalletTabButton.dataset.walletTabTarget);
    const walletTransactions = event.target.closest("[data-wallet-transactions]");
    if (walletTransactions) {
      navigate("transactions");
      $("#transaction-search").value = walletTransactions.dataset.walletTransactions;
      filterTransactions();
    }
  });
  $("#wallet-tabs").addEventListener("keydown", (event) => {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const tabs = $$("#wallet-tabs [role='tab']");
    const currentIndex = tabs.indexOf(document.activeElement);
    const nextIndex = event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
        : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    if (!tabs[nextIndex]) return;
    event.preventDefault();
    tabs[nextIndex].focus();
    tabs[nextIndex].click();
  });
  walletInput.addEventListener("change", updateSelectionStatus);
  tokenInput.addEventListener("change", updateSelectionStatus);
  metadataInput.addEventListener("change", updateSelectionStatus);
  $("#session-select").addEventListener("change", (event) => {
    const next = sessions.find((session) => session.id === event.target.value);
    if (!next || next.id === currentSessionId) return;
    event.target.value = currentSessionId;
    requestSessionTransition({ type: "switch", sessionId: next.id });
  });
  $("#session-transition-save").addEventListener("click", () => resolveSessionTransition("save"));
  $("#session-transition-discard").addEventListener("click", () => resolveSessionTransition("discard"));
  $("#session-transition-cancel").addEventListener("click", () => resolveSessionTransition("cancel"));
  $("#session-transition-dialog").addEventListener("close", () => {
    if (!pendingSessionAction) return;
    pendingSessionAction = null;
    updateSessionControls();
  });
  $("#session-form").addEventListener("submit", saveSessionForm);
  $("#token-editor-form").addEventListener("submit", saveTokenForm);
  $("#wallet-editor-form").addEventListener("submit", saveWalletEditor);
  $("#row-editor-form").addEventListener("submit", saveRowCorrection);
  $("#restore-source-row").addEventListener("click", restoreSourceRow);
  $("#process-import").addEventListener("click", processImport);
  $("#wallet-search").addEventListener("input", filterWallets);
  $("#wallet-table-rows").addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-select-wallet]");
    if (!checkbox) return;
    const next = new Set(selectedWalletAddresses);
    if (checkbox.checked) next.add(checkbox.dataset.selectWallet);
    else next.delete(checkbox.dataset.selectWallet);
    saveWalletSelection(next);
  });
  $("#transaction-search").addEventListener("input", filterTransactions);
  $("#global-search-input").addEventListener("input", renderGlobalSearch);
  $("#global-search-input").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const results = $$("#global-search-results [data-global-search-result]");
      if (!results.length) return;
      event.preventDefault();
      results[event.key === "ArrowDown" ? 0 : results.length - 1].focus();
    } else if (event.key === "Enter" && globalSearchItems.length) {
      event.preventDefault();
      openGlobalSearchResult(0);
    }
  });
  $("#global-search-results").addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const results = $$("#global-search-results [data-global-search-result]");
    const index = results.indexOf(document.activeElement);
    const nextIndex = index + (event.key === "ArrowDown" ? 1 : -1);
    if (nextIndex >= 0 && nextIndex < results.length) {
      event.preventDefault();
      results[nextIndex].focus();
    } else if (event.key === "ArrowUp" && index === 0) {
      event.preventDefault();
      $("#global-search-input").focus();
    }
  });
  $("#transactions-selected-only").addEventListener("change", filterTransactions);
  $("#registry-search").addEventListener("input", filterTokenRegistry);
  $("#connection-search").addEventListener("input", renderConnections);
  $("#connections-flagged-only").addEventListener("change", renderConnections);
  $("#network-graph").addEventListener("pointerdown", startGraphDrag);
  $("#network-graph").addEventListener("pointermove", moveGraphNode);
  $("#network-graph").addEventListener("pointerup", finishGraphDrag);
  $("#network-graph").addEventListener("pointercancel", finishGraphDrag);
  $("#network-graph").addEventListener("click", (event) => {
    if (suppressGraphClick) {
      event.preventDefault();
      suppressGraphClick = false;
      return;
    }
    const node = event.target.closest(".graph-node");
    if (node) selectGraphEntity(node.dataset.graphKey);
  });
  $("#network-graph").addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const node = event.target.closest(".graph-node");
    if (!node) return;
    event.preventDefault();
    selectGraphEntity(node.dataset.graphKey);
  });
  document.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-copy]");
    if (!button) return;
    try { await navigator.clipboard.writeText(button.dataset.copy); } catch { button.title = "Clipboard unavailable in this browser"; }
  });
  window.addEventListener("beforeunload", (event) => {
    if (!currentSessionId) return;
    persistCurrentSession();
    event.preventDefault();
    event.returnValue = "";
  });
  document.addEventListener("contextmenu", openWorkspaceContextMenu);
  $("#workspace-context-menu").addEventListener("click", (event) => {
    const action = event.target.closest("[data-context-action]");
    if (!action) return;
    event.stopPropagation();
    handleContextAction(action.dataset.contextAction);
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openGlobalSearch();
      return;
    }
    const menu = $("#workspace-context-menu");
    if (menu.hidden) return;
    const items = $$(`#workspace-context-menu [role="menuitem"]`);
    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      hideWorkspaceContextMenu();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = (currentIndex + direction + items.length) % items.length;
      items[nextIndex]?.focus();
    }
  });
  window.addEventListener("resize", hideWorkspaceContextMenu);
  document.addEventListener("scroll", hideWorkspaceContextMenu, true);
  initializeLocalWorkspace();
})();
