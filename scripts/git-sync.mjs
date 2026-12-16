import { spawnSync } from "node:child_process"

const FORK = "ervinaanggraini/briefkasten"
const BASE = "main"
const SENSITIVE = /(^|\/)\.env(\.(?!example$)[^/]*)?$|\.pem$|\.key$|id_rsa|credentials/i

const git = (args, { quiet = false } = {}) => {
  const result = spawnSync("git", args, {
    encoding: "utf8",
    stdio: quiet ? ["ignore", "pipe", "pipe"] : ["ignore", "pipe", "inherit"],
  })
  return { ok: result.status === 0, out: (result.stdout ?? "").trim() }
}

const show = (args) => spawnSync("git", args, { stdio: "inherit" }).status === 0

const fail = (message) => {
  console.error(`\n[GAGAL] ${message}`)
  process.exit(1)
}

const parseArgs = (argv) => {
  const words = []
  let newBranch = null
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "-b" || argv[i] === "--branch") {
      newBranch = argv[++i] ?? null
    } else {
      words.push(argv[i])
    }
  }
  return { message: words.join(" ").trim(), newBranch }
}

const { message, newBranch } = parseArgs(process.argv.slice(2))

const root = git(["rev-parse", "--show-toplevel"], { quiet: true })
if (!root.ok) fail("Folder ini bukan repository git.")
process.chdir(root.out)

const remotes = git(["remote", "-v"], { quiet: true }).out
if (/ndom91/i.test(remotes)) fail("Ada remote ke ndom91. Hapus dulu, push hanya ke fork Ervina.")
const origin = git(["remote", "get-url", "origin"], { quiet: true }).out
if (!origin.toLowerCase().includes(FORK)) {
  fail(`origin harus ${FORK}, sekarang: ${origin || "(kosong)"}`)
}

let branch = git(["branch", "--show-current"], { quiet: true }).out
if (!branch) fail("Sedang detached HEAD. Pindah ke sebuah branch dulu.")

const dirty = () => git(["status", "--porcelain"], { quiet: true }).out.length > 0

if (branch === BASE && newBranch) {
  console.log(`\n> Membuat branch ${newBranch} dari ${BASE} (perubahan lokal ikut terbawa)`)
  if (!show(["switch", "-c", newBranch])) fail(`Tidak bisa membuat branch ${newBranch}.`)
  branch = newBranch
}

if (dirty()) {
  if (!message) {
    show(["status", "--short"])
    fail('Ada perubahan yang belum di-commit. Jalankan lagi dengan pesan: pnpm sync "pesan commit"')
  }
  git(["add", "-A"], { quiet: true })
  const staged = git(["diff", "--cached", "--name-only"], { quiet: true }).out.split("\n")
  const risky = staged.filter((file) => SENSITIVE.test(file))
  if (risky.length) {
    git(["reset", "-q"], { quiet: true })
    fail(`File sensitif ikut ter-stage, dibatalkan:\n  ${risky.join("\n  ")}`)
  }
  console.log("\n> Akan di-commit:")
  staged.forEach((file) => console.log(`  ${file}`))
  if (!show(["commit", "-q", "-m", message])) fail("Commit gagal.")
}

console.log("\n> Mengambil data terbaru dari GitHub")
if (!show(["fetch", "origin"])) fail("git fetch gagal. Cek koneksi internet.")

if (branch === BASE) {
  if (!show(["merge", "--ff-only", `origin/${BASE}`])) {
    fail(
      `${BASE} lokalmu punya commit yang tidak ada di GitHub. Pindahkan dulu ke branch: pnpm sync -b nama-branch`
    )
  }
  const ahead = git(["rev-list", "--count", `origin/${BASE}..HEAD`], { quiet: true }).out
  if (ahead !== "0") {
    fail(`${BASE} di GitHub diproteksi. Push lewat branch: pnpm sync -b nama-branch`)
  }
  console.log(`\n[OK] ${BASE} lokal sudah sama dengan GitHub. Tidak ada yang perlu di-push.`)
  process.exit(0)
}

git(["fetch", "origin", `${BASE}:${BASE}`], { quiet: true })

console.log(`\n> Menggabungkan origin/${BASE} ke ${branch}`)
if (!show(["merge", "--no-edit", `origin/${BASE}`])) {
  const conflicts = git(["diff", "--name-only", "--diff-filter=U"], { quiet: true }).out
  fail(
    `Ada konflik di:\n  ${conflicts.split("\n").join("\n  ")}\n` +
      "Selesaikan konfliknya, lalu 'git add' file itu dan 'git commit'. Setelah itu jalankan pnpm sync lagi.\n" +
      "Untuk membatalkan: git merge --abort"
  )
}

console.log(`\n> Push ${branch} ke origin`)
if (!show(["push", "-u", "origin", branch])) {
  fail("Push gagal. Kalau ditolak karena branch sudah berubah di GitHub, jalankan pnpm sync lagi.")
}

console.log(`\n[OK] ${branch} sudah ter-push dan berisi ${BASE} terbaru.`)
console.log("Buat Pull Request lewat link ini (base repository harus " + FORK + "):")
console.log(`https://github.com/${FORK}/compare/${BASE}...${encodeURIComponent(branch)}?expand=1`)
