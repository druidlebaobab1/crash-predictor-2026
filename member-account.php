<?php
error_reporting(0);
ini_set("display_errors", "0");

header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: no-store");

$dataDir = __DIR__ . DIRECTORY_SEPARATOR . "data";
if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}
$storeFile = $dataDir . DIRECTORY_SEPARATOR . "members.json";

function members_normalize_email($email) {
    $email = str_replace(["\r", "\n", "\t", "\0", "\xC2\xA0"], "", (string) $email);
    $email = strtolower(trim($email));
    return str_replace(" ", "", $email);
}

function members_read_store($file) {
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    $data = json_decode((string) $raw, true);
    return is_array($data) ? $data : [];
}

function members_write_store($file, $members) {
    if (!is_array($members)) {
        return false;
    }
    $tmp = $file . ".tmp";
    $json = json_encode($members, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $ok = @file_put_contents($tmp, $json, LOCK_EX);
    if ($ok === false) {
        return false;
    }
    return @rename($tmp, $file);
}

function members_parse_ts($value) {
    $value = trim((string) $value);
    if ($value === "") {
        return 0;
    }
    $ts = strtotime($value);
    return $ts ? (int) $ts : 0;
}

function members_later_iso($left, $right) {
    $leftTs = members_parse_ts($left);
    $rightTs = members_parse_ts($right);
    if ($rightTs > $leftTs) {
        return trim((string) $right);
    }
    return trim((string) $left);
}

function members_is_active($record) {
    if (!is_array($record)) {
        return false;
    }
    $expiresTs = members_parse_ts($record["subscriptionExpiresAt"] ?? ($record["vipUntil"] ?? ""));
    if ($expiresTs > 0) {
        return $expiresTs > time();
    }
    return !empty($record["isSubscribed"]);
}

function members_public_record($record) {
    if (!is_array($record)) {
        return null;
    }
    $expiresAt = (string) ($record["subscriptionExpiresAt"] ?? ($record["vipUntil"] ?? ""));
    $active = members_is_active($record);
    return [
        "email" => members_normalize_email($record["email"] ?? ""),
        "uniqueId" => (string) ($record["uniqueId"] ?? ""),
        "name" => (string) ($record["name"] ?? "Client"),
        "phone" => (string) ($record["phone"] ?? ""),
        "passwordHash" => (string) ($record["passwordHash"] ?? ""),
        "isSubscribed" => $active,
        "registeredAt" => (string) ($record["registeredAt"] ?? ""),
        "paymentDate" => (string) ($record["paymentDate"] ?? ""),
        "subscriptionExpiresAt" => $expiresAt,
        "vipUntil" => $expiresAt,
        "lastPaymentRef" => (string) ($record["lastPaymentRef"] ?? ""),
        "referredBy" => (string) ($record["referredBy"] ?? ""),
        "paidReferralCount" => (int) ($record["paidReferralCount"] ?? 0)
    ];
}

$method = strtoupper((string) ($_SERVER["REQUEST_METHOD"] ?? "GET"));
$body = json_decode((string) file_get_contents("php://input"), true);
if (!is_array($body)) {
    $body = is_array($_POST) ? $_POST : [];
}

$action = strtolower(trim((string) ($body["action"] ?? "")));
$email = members_normalize_email($_GET["email"] ?? ($body["email"] ?? ""));
$members = members_read_store($storeFile);
$cycleFile = $dataDir . DIRECTORY_SEPARATOR . "signal-cycles.json";

function signal_cycles_read($file) {
    if (!is_file($file)) {
        return [];
    }
    $raw = @file_get_contents($file);
    $data = json_decode((string) $raw, true);
    return is_array($data) ? $data : [];
}

function signal_cycles_write($file, $cycles) {
    $tmp = $file . ".tmp";
    $json = json_encode($cycles, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (@file_put_contents($tmp, $json, LOCK_EX) === false) {
        return false;
    }
    return @rename($tmp, $file);
}

function signal_cycle_key($email, $uniqueId) {
    $email = members_normalize_email($email);
    $uniqueId = strtoupper(trim((string) $uniqueId));
    if ($email !== "") {
        return "email:" . $email;
    }
    if ($uniqueId !== "") {
        return "id:" . $uniqueId;
    }
    return "";
}

function signal_is_demo_account($email) {
    return strtolower(trim((string) $email)) === "admin@crashpredictor.fr";
}

function signal_cycle_times($email) {
    $demo = signal_is_demo_account($email);
    return [
        "cycleMs" => $demo ? 8 * 1000 : 30 * 60 * 1000,
        "armMs" => $demo ? 10 * 1000 : 60 * 1000,
        "holdMs" => $demo ? 4 * 1000 : 20 * 1000,
        "cycleSec" => $demo ? 8 : 30 * 60
    ];
}

function signal_sanitize_game($id) {
    $ok = ["crash", "aviator", "luckyjet", "mines", "penalty", "apple"];
    $id = strtolower(trim((string) $id));
    return in_array($id, $ok, true) ? $id : "";
}

function signal_cycle_payload($startedAt, $armedAt, $now, $email = "", $extra = []) {
    $times = signal_cycle_times($email);
    $cycleMs = $times["cycleMs"];
    $armMs = $times["armMs"];
    $elapsedMs = max(0, ($now - $startedAt) * 1000);
    $ready = $elapsedMs >= $cycleMs;
    $armRemain = 0;
    if ($armedAt > 0) {
        $armRemain = max(0, $armMs - max(0, ($now - $armedAt) * 1000));
    }
    $flightAt = (int) ($extra["flightAt"] ?? 0);
    $flightMs = (int) ($extra["flightMs"] ?? 0);
    $targetMult = round((float) ($extra["targetMult"] ?? 0), 2);
    $forceMult = round((float) ($extra["forceMult"] ?? 0), 2);
    $armedGame = signal_sanitize_game($extra["armedGame"] ?? "");
    $calEndsAt = (int) ($extra["calEndsAt"] ?? ($startedAt + (int) ceil($cycleMs / 1000)));
    $flightElapsed = 0;
    $flightRemain = 0;
    if ($flightAt > 0 && $flightMs > 0) {
        $flightElapsed = max(0, ($now - $flightAt) * 1000);
        $flightRemain = max(0, $flightMs - $flightElapsed);
    }
    return [
        "ok" => true,
        "now" => $now,
        "startedAt" => $startedAt,
        "armedAt" => $armedAt,
        "ready" => $ready,
        "remainingMs" => $ready ? 0 : max(0, $cycleMs - $elapsedMs),
        "armRemainingMs" => $armRemain,
        "cycleMs" => $cycleMs,
        "armMs" => $armMs,
        "flightAt" => $flightAt,
        "flightMs" => $flightMs,
        "flightElapsedMs" => $flightElapsed,
        "flightRemainingMs" => $flightRemain,
        "targetMult" => $targetMult,
        "forceMult" => $forceMult,
        "armedGame" => $armedGame,
        "calEndsAt" => $calEndsAt,
        "holdMs" => (int) ($times["holdMs"] ?? 20000)
    ];
}

if ($method === "POST" && $action === "signal_cycle") {
    $uniqueId = strtoupper(trim((string) ($body["uniqueId"] ?? "")));
    $op = strtolower(trim((string) ($body["op"] ?? "ensure")));
    $key = signal_cycle_key($email, $uniqueId);
    if ($key === "") {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "missing_identity"]);
        exit;
    }
    $now = time();
    $cycles = signal_cycles_read($cycleFile);
    $row = is_array($cycles[$key] ?? null) ? $cycles[$key] : [];
    $startedAt = (int) ($row["startedAt"] ?? 0);
    $armedAt = (int) ($row["armedAt"] ?? 0);
    $flightAt = (int) ($row["flightAt"] ?? 0);
    $flightMs = (int) ($row["flightMs"] ?? 0);
    $targetMult = round((float) ($row["targetMult"] ?? 0), 2);
    $forceMult = round((float) ($row["forceMult"] ?? 0), 2);
    $armedGame = signal_sanitize_game($row["armedGame"] ?? "");
    if ($email !== "" && is_array($members[$email] ?? null)) {
        $startedAt = max($startedAt, (int) ($members[$email]["signalCycleStartedAt"] ?? 0));
        $armedAt = max($armedAt, (int) ($members[$email]["signalArmedAt"] ?? 0));
    }
    if ($startedAt <= 0 || $startedAt > $now) {
        $startedAt = $now;
        $armedAt = 0;
        $flightAt = 0;
        $flightMs = 0;
        $targetMult = 0;
    }
    $times = signal_cycle_times($email);
    $cycleSec = $times["cycleSec"];
    $armSec = (int) ceil($times["armMs"] / 1000);

    if ($op === "force" && signal_is_demo_account($email)) {
        $incoming = round((float) ($body["forceMult"] ?? ($body["targetMult"] ?? 0)), 2);
        $forceMult = ($incoming >= 1.01 && $incoming <= 100) ? $incoming : 0;
    } elseif ($op === "arm") {
        if (($now - $startedAt) >= $cycleSec) {
            if ($armedAt <= 0 || $armedAt > $now) {
                $armedAt = $now;
                $flightAt = 0;
                $flightMs = 0;
                $targetMult = 0;
            }
        }
    } elseif ($op === "fly") {
        $incomingMult = round((float) ($body["targetMult"] ?? 0), 2);
        $incomingMs = max(4000, min(40000, (int) ($body["flightMs"] ?? 0)));
        if ($armedAt > 0 && $flightAt <= 0) {
            $armEnd = $armedAt + $armSec;
            $flightAt = ($armEnd > 0 && $armEnd <= $now) ? $armEnd : $now;
            if ($incomingMult >= 1.01 && $incomingMult <= 100) {
                $targetMult = $incomingMult;
            }
            $flightMs = $incomingMs > 0 ? $incomingMs : 12000;
            $forceMult = 0;
        }
        $armedGame = signal_sanitize_game($body["armedGame"] ?? $armedGame);
    } elseif ($op === "reveal") {
        $incomingMult = round((float) ($body["targetMult"] ?? 0), 2);
        $incomingMs = max(4000, min(40000, (int) ($body["flightMs"] ?? $times["holdMs"])));
        $armedAt = $now;
        $flightAt = $now;
        $flightMs = $incomingMs > 0 ? $incomingMs : (int) $times["holdMs"];
        if ($incomingMult >= 1.01 && $incomingMult <= 100) {
            $targetMult = $incomingMult;
        }
        $armedGame = signal_sanitize_game($body["armedGame"] ?? $armedGame);
        $forceMult = 0;
    } elseif ($op === "unlock") {
        $armedGame = "";
    } elseif ($op === "complete") {
        $endedAt = (int) ($body["endedAt"] ?? 0);
        if ($endedAt <= 0 || $endedAt > $now) {
            $endedAt = $now;
        }
        if ($flightAt > 0 && $flightMs > 0) {
            $naturalEnd = $flightAt + (int) ceil($flightMs / 1000);
            if ($naturalEnd > 0 && $naturalEnd <= $now) {
                $endedAt = min($endedAt, $naturalEnd);
            }
        }
        $startedAt = $endedAt;
        $armedAt = 0;
        $flightAt = 0;
        $flightMs = 0;
        $targetMult = 0;
        if (isset($body["armedGame"])) {
            $armedGame = signal_sanitize_game($body["armedGame"]);
        }
    }

    if ($flightAt > 0 && $flightMs > 0) {
        $flightEnd = $flightAt + (int) ceil($flightMs / 1000);
        if ($now >= $flightEnd && $op === "ensure") {
            $startedAt = $flightEnd;
            $armedAt = 0;
            $flightAt = 0;
            $flightMs = 0;
            $targetMult = 0;
        }
    } elseif ($armedAt > 0 && $flightAt <= 0 && $now > ($armedAt + $armSec + 20) && $op === "ensure") {
        $startedAt = $armedAt + $armSec + 16;
        $armedAt = 0;
    }

    $store = [
        "startedAt" => $startedAt,
        "armedAt" => $armedAt,
        "flightAt" => $flightAt,
        "flightMs" => $flightMs,
        "targetMult" => $targetMult,
        "forceMult" => $forceMult,
        "armedGame" => $armedGame,
        "calEndsAt" => $startedAt + $cycleSec,
        "updatedAt" => $now
    ];
    $cycles[$key] = $store;
    if ($email !== "" && $uniqueId !== "") {
        $cycles["id:" . $uniqueId] = $store;
    }
    signal_cycles_write($cycleFile, $cycles);
    if ($email !== "" && is_array($members[$email] ?? null)) {
        $members[$email]["signalCycleStartedAt"] = $startedAt;
        $members[$email]["signalArmedAt"] = $armedAt;
        members_write_store($storeFile, $members);
    }
    echo json_encode(signal_cycle_payload($startedAt, $armedAt, $now, $email, $store));
    exit;
}

if ($method === "POST" && $action === "heartbeat") {
    if ($email === "" || strpos($email, "@") === false) {
        echo json_encode(["ok" => false]);
        exit;
    }
    if (is_array($members[$email] ?? null)) {
        $members[$email]["lastSeen"] = time();
        $uid = trim((string) ($body["uniqueId"] ?? ""));
        if ($uid !== "" && trim((string) ($members[$email]["uniqueId"] ?? "")) === "") {
            $members[$email]["uniqueId"] = $uid;
        }
        members_write_store($storeFile, $members);
    }
    echo json_encode(["ok" => true]);
    exit;
}

if ($method === "POST" && ($action === "save" || $action === "" || $action === "member_account")) {
    if ($email === "" || strpos($email, "@") === false) {
        http_response_code(400);
        echo json_encode(["ok" => false, "error" => "invalid_email"]);
        exit;
    }
    $existing = is_array($members[$email] ?? null) ? $members[$email] : [];
    $isNewMember = empty($existing);
    $existingExpires = (string) ($existing["subscriptionExpiresAt"] ?? ($existing["vipUntil"] ?? ""));
    $incomingExpires = (string) ($body["subscriptionExpiresAt"] ?? ($body["vipUntil"] ?? ""));
    $existingRef = trim((string) ($existing["lastPaymentRef"] ?? ""));
    $incomingRef = trim((string) ($body["lastPaymentRef"] ?? ""));
    $expiresAt = $existingExpires;
    $paymentDate = (string) ($existing["paymentDate"] ?? "");
    $lastPaymentRef = $existingRef;

    if ($existingExpires === "" && $incomingExpires !== "") {
        $expiresAt = $incomingExpires;
        $paymentDate = (string) ($body["paymentDate"] ?? $paymentDate);
        if ($incomingRef !== "") {
            $lastPaymentRef = $incomingRef;
        }
    } elseif ($incomingRef !== "" && $incomingRef !== $existingRef) {
        $expiresAt = members_later_iso($existingExpires, $incomingExpires);
        if ($expiresAt === $incomingExpires && $incomingExpires !== "") {
            $paymentDate = (string) ($body["paymentDate"] ?? date("c"));
            $lastPaymentRef = $incomingRef;
        }
    }

    $expiresTs = members_parse_ts($expiresAt);
    if ($expiresTs > 0) {
        $isSubscribed = $expiresTs > time();
    } else {
        $isSubscribed = !empty($body["isSubscribed"]) || !empty($existing["isSubscribed"]);
    }

    $incoming = [
        "email" => $email,
        "uniqueId" => (string) ($body["uniqueId"] ?? ($existing["uniqueId"] ?? "")),
        "name" => (string) ($body["name"] ?? ($existing["name"] ?? "Client")),
        "phone" => (string) ($body["phone"] ?? ($existing["phone"] ?? "")),
        "passwordHash" => (string) ($body["passwordHash"] ?? ($existing["passwordHash"] ?? "")),
        "isSubscribed" => $isSubscribed,
        "registeredAt" => (string) ($body["registeredAt"] ?? ($existing["registeredAt"] ?? date("Y-m-d"))),
        "paymentDate" => $paymentDate,
        "subscriptionExpiresAt" => $expiresAt,
        "vipUntil" => $expiresAt,
        "lastPaymentRef" => $lastPaymentRef,
        "referredBy" => (string) (($existing["referredBy"] ?? "") !== "" ? $existing["referredBy"] : ($body["referredBy"] ?? "")),
        "paidReferralCount" => (int) ($existing["paidReferralCount"] ?? 0),
        "creditedFilleuls" => is_array($existing["creditedFilleuls"] ?? null) ? $existing["creditedFilleuls"] : [],
        "signalCycleStartedAt" => (int) ($existing["signalCycleStartedAt"] ?? 0),
        "signalArmedAt" => (int) ($existing["signalArmedAt"] ?? 0),
        "lastSeen" => (int) ($existing["lastSeen"] ?? 0),
        "welcomeSent" => !empty($existing["welcomeSent"]),
        "emailOptOut" => !empty($existing["emailOptOut"]),
        "broadcastSent" => !empty($existing["broadcastSent"]),
        "signalBroadcastKey" => (string) ($existing["signalBroadcastKey"] ?? ""),
        "emailInboxOk" => !empty($existing["emailInboxOk"]),
        "emailBounced" => !empty($existing["emailBounced"]),
        "emailLastEvent" => (string) ($existing["emailLastEvent"] ?? ""),
        "emailLastEventAt" => (int) ($existing["emailLastEventAt"] ?? 0),
        "lastAbandonEmailAt" => (int) ($existing["lastAbandonEmailAt"] ?? 0)
    ];
    if (!empty($existing["uniqueId"]) && $incoming["uniqueId"] === "") {
        $incoming["uniqueId"] = $existing["uniqueId"];
    }
    if (!empty($existing["passwordHash"]) && $incoming["passwordHash"] === "") {
        $incoming["passwordHash"] = $existing["passwordHash"];
    }
    $members[$email] = $incoming;
    members_write_store($storeFile, $members);
    if ($isNewMember) {
        require_once __DIR__ . DIRECTORY_SEPARATOR . "mail-resend.php";
        if (function_exists("mail_send_welcome")) {
            try {
                mail_send_welcome($email, (string) ($incoming["uniqueId"] ?? ""), (string) ($incoming["name"] ?? ""));
            } catch (Throwable $e) {
                if (function_exists("maketou_log")) {
                    maketou_log("mail_send", ["ok" => false, "error" => $e->getMessage()]);
                }
                error_log("[resend] error message=" . $e->getMessage());
            }
        }
    }
    echo json_encode(["ok" => true, "account" => members_public_record($incoming)]);
    exit;
}

if ($email === "" || strpos($email, "@") === false) {
    http_response_code(400);
    echo json_encode(["ok" => false, "error" => "invalid_email"]);
    exit;
}

$found = is_array($members[$email] ?? null) ? $members[$email] : null;
if (!$found) {
    echo json_encode(["ok" => true, "account" => null]);
    exit;
}

echo json_encode(["ok" => true, "account" => members_public_record($found)]);
