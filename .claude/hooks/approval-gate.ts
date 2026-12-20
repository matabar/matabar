// PreToolUse hook for Bash (registered in .claude/settings.json). It puts the
// commands that change cloud, state or GitHub settings behind the owner's
// explicit approval (AGENTS.md, "Approval gate"; the gated set is listed in
// docs/infrastructure/approval-gate.md, "Approval gate"). For such a command
// it answers "ask", so Claude Code shows its normal permission prompt with the
// reason; in the modes where no prompt can be shown (bypassPermissions,
// dontAsk), and in sessions where the prompt may be answered without the
// owner seeing it (Remote Control, the desktop app, `claude -p` and the SDKs,
// an unknown entry point; see unseenPrompt), it answers "deny" with the same
// reason. One exact command, the reviewer's issue filing (isIssueFiling), gets
// "allow" in every mode when the reviewer subagent runs it (`agent_type` in
// the hook input). Every other command gets no answer, so the normal
// permission flow applies unchanged.
//
// The command is parsed as shell: chains (`;`, `&&`, `||`, `|`, newlines),
// subshells, `$(...)` and backticks (also inside double quotes and unquoted
// heredocs), quoting and escapes, `env`/`sudo`/`timeout`/`xargs`-style
// wrappers, `bun --bun`/`bunx`/`npx`, and `sh -c`/`eval`
// strings. `nix`, `nix-shell` and `direnv` are not parsed: every
// command their line could run is checked, a word none of those covers
// asks when it mentions a gated tool, and the line asks when it names a
// gated tool and a changing verb (see nixLike). When a part
// cannot be parsed, or the program is computed (a variable, a glob), it
// asks if the command mentions a gated tool or verb.
// Apart from the repository's three Terragrunt scripts and aliases or
// functions defined in the same line, it does not follow scripts, aliases,
// functions or programs the command runs (see "Known bypasses" in
// docs/infrastructure/approval-gate.md).
//
// Every answer, and every block (exit 2), is appended as one JSON line to a
// local, gitignored decision log in the checkout (LOG_PATH; what it holds is
// in docs/infrastructure/approval-gate.md, "Decision log"). A failure to
// write it never changes the decision.
//
// Fail safe: unreadable input blocks (exit 2); an error inside the analysis
// blocks (exit 2) when the command mentions a gated tool and lets it through
// otherwise, so a parser bug never stops plain commands; a crash or timeout of
// the hook process itself (Bun missing, for example) blocks the call through
// `"onFailure": "block"` in the settings entry.
import {createHash} from 'node:crypto';
import {appendFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {readInput, repoRoot} from './lib';

type Word = {text: string; dynamic: boolean; quoted: boolean};
// pipedIn: stdin comes from a pipe; procIn: an argument is a process
// substitution `<(...)` (a file holding generated text).
type Seg = {
  words: Word[];
  bodies: string[];
  pipedIn: boolean;
  procIn?: boolean;
};

// Any of these in a command that cannot be fully parsed makes the hook ask.
const GATED_NAME =
  /terragrunt|\btofu\b|terraform|gcloud|gsutil|\bbq\b|infra:(apply|bootstrap-apply|tg)\b|bootstrap-apply|\bgh\s+(api|workflow|secret|variable|repo)\b|git\s+push|push\s+(-f|--force|--mirror|--delete)/;
// GATED_NAME plus the Nix attribute names of the same tools.
const GATED_NIX = new RegExp(`${GATED_NAME.source}|opentofu|google-cloud-sdk`);
// Verbs that, after a computed program name, make the hook ask.
const DANGEROUS_VERBS = new Set([
  'apply',
  'destroy',
  'import',
  'taint',
  'untaint',
  'force-unlock',
  'state',
  'deploy',
  'delete',
  'create',
  'update',
  'set',
  'push',
  'bootstrap-apply',
  'infra:apply',
  'infra:bootstrap-apply',
  'infra:tg',
]);
// Whether a sed script can run a shell command: the `e` command, or the `e`
// flag of `s`. It walks the script command by command (addresses, `/regex/`
// and `\cREGEXc` included, `s` and `y` arguments skipped), so an `e` inside a
// regex or a replacement does not count. Unreadable input counts as true.
function sedRunsCommand(script: string): boolean {
  let i = 0;
  const n = script.length;
  const delimited = (d: string): boolean => {
    // From just after an opening delimiter to just after the closing one.
    while (i < n && script[i] !== d) {
      if (script[i] === '\\') i++;
      i++;
    }
    if (i >= n) return false;
    i++;
    return true;
  };
  const address = (): boolean => {
    if (script[i] === '/' || script[i] === '\\') {
      const d = script[i] === '/' ? '/' : script[i + 1];
      i += script[i] === '/' ? 1 : 2;
      if (d === undefined || !delimited(d)) return false;
      while (script[i] === 'I' || script[i] === 'M') i++;
    } else {
      while (i < n && /[0-9$~+]/.test(script[i])) i++;
    }
    return true;
  };
  while (i < n) {
    while (i < n && /[\s;{}]/.test(script[i])) i++;
    if (i >= n) break;
    if (!address()) return true;
    while (script[i] === ' ') i++;
    if (script[i] === ',') {
      i++;
      while (script[i] === ' ') i++;
      if (!address()) return true;
    }
    while (i < n && /[\s!]/.test(script[i])) i++;
    const c = script[i++];
    if (c === undefined) break;
    if (c === 'e') return true;
    if (c === 's' || c === 'y') {
      const d = script[i++];
      if (d === undefined || d === '\n' || d === '\\') return true;
      if (!delimited(d) || !delimited(d)) return true;
      if (c === 's') {
        const flags = script.slice(i).match(/^[a-zA-Z0-9]*/)?.[0] ?? '';
        if (flags.includes('e')) return true;
        i += flags.length;
        // A `w` flag takes a file name to the end of the line.
        if (flags.includes('w')) while (i < n && script[i] !== '\n') i++;
      }
      continue;
    }
    if ('aicrRwW'.includes(c)) {
      // Text or a file name to the end of the line.
      while (i < n && script[i] !== '\n') i++;
      continue;
    }
    if (':btT'.includes(c)) {
      // A label to `;` or the end of the line.
      while (i < n && script[i] !== '\n' && script[i] !== ';') i++;
      continue;
    }
    if ('qQlL'.includes(c)) {
      while (i < n && /[ 0-9]/.test(script[i])) i++;
      continue;
    }
    // One-letter commands (p, d, n, N, g, G, h, H, x, D, P, z, F, =, #...).
    if (c === '#') while (i < n && script[i] !== '\n') i++;
  }
  return false;
}

// Programs whose arguments are data, never a command to run.
const DATA_PROGRAMS = new Set(
  (
    'echo printf grep egrep fgrep rg ag ack cat less more head tail wc sort uniq cut tr sed jq yq ls cd ' +
    'pwd test [ [[ man which whereis type help tldr file stat diff cmp mkdir rmdir touch rm cp mv ln ' +
    'chmod tee true false read export local declare unset set shift return exit wait kill sleep ' +
    'basename dirname realpath readlink date open code vim nano column fold fmt nl rev'
  ).split(' '),
);
const SHELLS = new Set([
  'sh',
  'bash',
  'zsh',
  'dash',
  'ksh',
  'fish',
  'mksh',
  'yash',
]);
const CODE_RUNNERS = new Set(
  (
    'python python3 node nodejs perl ruby php deno osascript awk gawk mawk nawk expect lua tclsh ' +
    'pwsh powershell Rscript swift make gmake just task'
  ).split(' '),
);

// ---------------------------------------------------------------- parsing

class Parser {
  i = 0;
  segs: Seg[] = [];
  unparseable = false;
  constructor(readonly s: string) {}

  // The words of every command in the input, for `--args="..."`.
  words(): Word[] {
    this.list(null);
    return this.segs.flatMap(s => s.words);
  }

  // Parse commands until `term` (")" or "`") or the end of the input.
  list(term: string | null): void {
    const s = this.s;
    let seg: Seg = {words: [], bodies: [], pipedIn: false};
    let pending: Array<{
      delim: string;
      strip: boolean;
      expand: boolean;
      seg: Seg;
    }> = [];
    const finish = (piped: boolean) => {
      if (seg.words.length > 0 || seg.bodies.length > 0) this.segs.push(seg);
      seg = {words: [], bodies: [], pipedIn: piped};
    };
    while (this.i < s.length) {
      const c = s[this.i];
      if (term !== null && c === term) {
        this.i++;
        finish(false);
        return;
      }
      if (c === '\\' && s[this.i + 1] === '\n') {
        this.i += 2;
      } else if (c === ' ' || c === '\t' || c === '\r') {
        this.i++;
      } else if (c === '\n') {
        this.i++;
        finish(false);
        for (const h of pending)
          this.heredoc(h.delim, h.strip, h.expand, h.seg);
        pending = [];
      } else if (c === '#') {
        while (this.i < s.length && s[this.i] !== '\n') this.i++;
      } else if (c === '&' && s[this.i + 1] === '>') {
        this.i += s[this.i + 2] === '>' ? 3 : 2;
        this.redirectTarget(seg);
      } else if (c === ';' || c === '&' || c === '|') {
        let op = c;
        this.i++;
        while (this.i < s.length && ';&|'.includes(s[this.i]))
          op += s[this.i++];
        finish(op === '|' || op === '|&');
      } else if (c === '(') {
        // Subshell, function parentheses or arithmetic: parse its contents.
        this.i++;
        finish(false);
        this.list(')');
      } else if (c === ')') {
        // A `)` with nothing open: a case pattern or a syntax error.
        this.i++;
        this.unparseable = true;
        finish(false);
      } else if (c === '<' || c === '>') {
        this.redirect(seg, h => pending.push(h));
      } else {
        const w = this.word(term);
        if (w === null) continue;
        if (
          !w.quoted &&
          /^\d+$/.test(w.text) &&
          (s[this.i] === '<' || s[this.i] === '>')
        )
          continue; // fd number
        seg.words.push(w);
      }
    }
    if (term !== null) this.unparseable = true;
    finish(false);
    if (pending.length > 0) this.unparseable = true;
  }

  redirect(
    seg: Seg,
    addHeredoc: (h: {
      delim: string;
      strip: boolean;
      expand: boolean;
      seg: Seg;
    }) => void,
  ): void {
    const s = this.s;
    const c = s[this.i];
    if (s[this.i + 1] === '(') {
      // Process substitution: a command list that runs. Commands inside
      // `>(...)` read the outer command's output, like a pipe.
      this.i += 2;
      const start = this.segs.length;
      this.list(')');
      seg.procIn = true;
      if (c === '>' && this.segs[start]) this.segs[start].pipedIn = true;
      return;
    }
    if (c === '<' && s.startsWith('<<<', this.i)) {
      this.i += 3;
      const w = this.redirectTarget(seg);
      if (w !== null) seg.bodies.push(w.text);
      return;
    }
    if (c === '<' && s[this.i + 1] === '<') {
      const strip = s[this.i + 2] === '-';
      this.i += strip ? 3 : 2;
      while (s[this.i] === ' ' || s[this.i] === '\t') this.i++;
      const w = this.word(null);
      if (w === null) {
        this.unparseable = true;
        return;
      }
      addHeredoc({delim: w.text, strip, expand: !w.quoted, seg});
      return;
    }
    this.i++;
    while (this.i < s.length && '<>&|'.includes(s[this.i])) this.i++;
    this.redirectTarget(seg);
  }

  redirectTarget(_seg: Seg): Word | null {
    while (this.s[this.i] === ' ' || this.s[this.i] === '\t') this.i++;
    return this.word(null);
  }

  heredoc(delim: string, strip: boolean, expand: boolean, seg: Seg): void {
    const s = this.s;
    const lines: string[] = [];
    while (this.i < s.length) {
      let end = s.indexOf('\n', this.i);
      if (end < 0) end = s.length;
      let line = s.slice(this.i, end);
      this.i = end + 1;
      if (strip) line = line.replace(/^\t+/, '');
      if (line === delim) {
        const body = lines.join('\n');
        seg.bodies.push(body);
        if (expand) this.expansionsIn(body);
        return;
      }
      lines.push(line);
    }
    this.i = s.length;
    this.unparseable = true;
    seg.bodies.push(lines.join('\n'));
  }

  // Parse the `$(...)` and backticks of text that is expanded like the
  // inside of double quotes (an unquoted heredoc body).
  expansionsIn(text: string): void {
    const p = new Parser(text);
    p.double(false);
    this.segs.push(...p.segs);
    if (p.unparseable) this.unparseable = true;
  }

  // One word, with quotes removed and escapes decoded; null at an operator.
  word(term: string | null): Word | null {
    const s = this.s;
    const w: Word = {text: '', dynamic: false, quoted: false};
    let started = false;
    let brace = false;
    while (this.i < s.length) {
      const c = s[this.i];
      if (' \t\r\n;&|()<>'.includes(c)) break;
      if (c === '`' && term === '`') break;
      started = true;
      if (c === '\\') {
        if (s[this.i + 1] !== '\n') w.text += s[this.i + 1] ?? '';
        this.i += 2;
      } else if (c === "'") {
        const end = s.indexOf("'", this.i + 1);
        if (end < 0) {
          this.unparseable = true;
          w.text += s.slice(this.i + 1);
          this.i = s.length;
        } else {
          w.text += s.slice(this.i + 1, end);
          this.i = end + 1;
        }
        w.quoted = true;
      } else if (c === '"') {
        this.i++;
        const r = this.double(true);
        w.text += r.text;
        w.dynamic ||= r.dynamic;
        w.quoted = true;
      } else if (c === '`') {
        this.i++;
        this.list('`');
        w.text += '\0';
        w.dynamic = true;
      } else if (c === '$') {
        const r = this.dollar();
        w.text += r.text;
        w.dynamic ||= r.dynamic;
        if (r.quoted) w.quoted = true;
      } else {
        if ('*?['.includes(c)) w.dynamic = true;
        if (c === '{') brace = true;
        if (c === ',' && brace) w.dynamic = true;
        w.text += c;
        this.i++;
      }
    }
    return started ? w : null;
  }

  // The inside of double quotes, after the opening quote. With `closing`
  // false, reads to the end of the input (heredoc bodies).
  double(closing: boolean): {text: string; dynamic: boolean} {
    const s = this.s;
    let text = '';
    let dynamic = false;
    while (this.i < s.length) {
      const c = s[this.i];
      if (closing && c === '"') {
        this.i++;
        return {text, dynamic};
      }
      if (c === '\\') {
        const n = s[this.i + 1] ?? '';
        if ('$`"\\'.includes(n) && n !== '') text += n;
        else if (n !== '\n') text += c + n;
        this.i += 2;
      } else if (c === '`') {
        this.i++;
        this.list('`');
        text += '\0';
        dynamic = true;
      } else if (c === '$') {
        const r = this.dollar(true);
        text += r.text;
        dynamic ||= r.dynamic;
      } else {
        text += c;
        this.i++;
      }
    }
    if (closing) this.unparseable = true;
    return {text, dynamic};
  }

  // A `$` expansion at this.i.
  dollar(inDouble = false): {text: string; dynamic: boolean; quoted?: boolean} {
    const s = this.s;
    const n = s[this.i + 1];
    if (n === '(' && s[this.i + 2] === '(') {
      this.i += 3;
      this.list(')');
      if (s[this.i] === ')') this.i++;
      return {text: '\0', dynamic: true};
    }
    if (n === '(') {
      this.i += 2;
      this.list(')');
      return {text: '\0', dynamic: true};
    }
    if (n === '{') {
      this.i += 2;
      let depth = 1;
      while (this.i < s.length && depth > 0) {
        const c = s[this.i];
        if (c === '$' && s[this.i + 1] === '(') {
          this.dollar();
          continue;
        }
        if (c === '`') {
          this.i++;
          this.list('`');
          continue;
        }
        if (c === '{') depth++;
        if (c === '}') depth--;
        this.i++;
      }
      if (depth > 0) this.unparseable = true;
      return {text: '\0', dynamic: true};
    }
    if (n === "'" && !inDouble) {
      this.i += 2;
      return {text: this.ansiC(), dynamic: false, quoted: true};
    }
    if (n === '"' && !inDouble) {
      this.i += 2;
      const r = this.double(true);
      return {...r, quoted: true};
    }
    if (n !== undefined && /[A-Za-z_]/.test(n)) {
      this.i += 2;
      while (this.i < s.length && /[A-Za-z0-9_]/.test(s[this.i])) this.i++;
      return {text: '\0', dynamic: true};
    }
    if (n !== undefined && /[0-9@*#?$!-]/.test(n)) {
      this.i += 2;
      return {text: '\0', dynamic: true};
    }
    this.i++;
    return {text: '$', dynamic: false};
  }

  // $'...' with its escapes decoded, so `$'\x74ofu'` reads as tofu.
  ansiC(): string {
    const s = this.s;
    let text = '';
    const simple: Record<string, string> = {
      n: '\n',
      t: '\t',
      r: '\r',
      a: '\x07',
      b: '\b',
      e: '\x1b',
      E: '\x1b',
      f: '\f',
      v: '\v',
      '\\': '\\',
      "'": "'",
      '"': '"',
      '?': '?',
    };
    while (this.i < s.length) {
      const c = s[this.i];
      if (c === "'") {
        this.i++;
        return text;
      }
      if (c !== '\\') {
        text += c;
        this.i++;
        continue;
      }
      const n = s[this.i + 1] ?? '';
      let m: RegExpMatchArray | null;
      const rest = s.slice(this.i + 1);
      if (n in simple) {
        text += simple[n];
        this.i += 2;
      } else if ((m = rest.match(/^x([0-9a-fA-F]{1,2})/))) {
        text += String.fromCharCode(parseInt(m[1], 16));
        this.i += 1 + m[0].length;
      } else if ((m = rest.match(/^([0-7]{1,3})/))) {
        text += String.fromCharCode(parseInt(m[1], 8));
        this.i += 1 + m[0].length;
      } else if (
        (m = rest.match(/^(?:u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,8}))/))
      ) {
        text += String.fromCodePoint(parseInt(m[1] ?? m[2], 16));
        this.i += 1 + m[0].length;
      } else if ((m = rest.match(/^c(.)/))) {
        text += String.fromCharCode(m[1].charCodeAt(0) & 31);
        this.i += 3;
      } else {
        text += c + n;
        this.i += 2;
      }
    }
    this.unparseable = true;
    return text;
  }
}

// ---------------------------------------------------------------- analysis

type Finding = string; // the gated command, for the reason text

class Analyser {
  findings: Finding[] = [];
  unsure = false; // something could not be parsed or resolved
  depth = 0;
  raw = ''; // the whole command line

  // Analyse a shell command string. `strict` is false for strings that are
  // only probably commands (arguments of unknown programs).
  command(src: string, strict = true): void {
    if (this.depth > 8) {
      this.unsure = true;
      return;
    }
    if (this.depth === 0) this.raw = src;
    this.depth++;
    const p = new Parser(src);
    p.list(null);
    if (p.unparseable) this.unsure = true;
    for (const seg of p.segs) this.segment(seg, strict);
    this.depth--;
  }

  gate(words: Word[], why: string): void {
    const cmd = words
      .map(w => w.text.replace(/\0/g, '$…'))
      .join(' ')
      .slice(0, 160);
    this.findings.push(`\`${cmd}\` (${why})`);
  }

  segment(seg: Seg, strict: boolean): void {
    const w = seg.words;
    let k = 0;
    const assigns = new Map<string, string>();
    // Assignments and shell keywords before the program.
    for (; k < w.length; k++) {
      const t = w[k].text;
      const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)\+?=(.*)$/s);
      if (m && !w[k].quoted) {
        assigns.set(m[1], m[2]);
        continue;
      }
      if (
        [
          '!',
          '{',
          '}',
          'then',
          'do',
          'else',
          'elif',
          'if',
          'while',
          'until',
          'time',
          'coproc',
          'fi',
          'done',
          'esac',
        ].includes(t)
      )
        continue;
      if (t === '-p' && k > 0 && w[k - 1].text === 'time') continue;
      break;
    }
    if (k >= w.length) {
      // Only assignments or keywords, or a shell reading a heredoc earlier.
      return;
    }
    const first = w[k].text;
    if (first === 'function') {
      // `function f { ...; }` or `function f() ...`: analyse the body.
      const body = w.slice(k + 2);
      if (body.length > 0) this.segment({...seg, words: body}, strict);
      return;
    }
    if (['for', 'select'].includes(first)) return;
    if (first === 'case') {
      this.unsure = true;
      return;
    }
    this.program(w.slice(k), seg, strict, assigns);
  }

  // words[0] is the program.
  program(
    words: Word[],
    seg: Seg,
    strict: boolean,
    assigns: Map<string, string>,
  ): void {
    if (words.length === 0) return;
    const p = words[0];
    const name = basename(p.text).replace(/^!/, '');
    const rest = words.slice(1);
    if (p.dynamic) {
      // `$TG apply`, `terra*grunt apply`: the program is not known here.
      const all = words.map(x => x.text).join(' ');
      if (GATED_NAME.test(all) || rest.some(x => DANGEROUS_VERBS.has(x.text))) {
        this.gate(
          words,
          'the program name is computed, so the hook cannot tell what runs',
        );
      }
      return;
    }
    switch (name) {
      case 'env':
        return this.env(rest, seg, strict);
      case 'command':
        if (rest[0] && ['-v', '-V'].includes(rest[0].text)) return;
        return this.program(skipFlags(rest, []), seg, strict, assigns);
      case 'exec':
        return this.program(skipFlags(rest, ['-a']), seg, strict, assigns);
      case 'builtin':
      case 'nohup':
      case 'noglob':
      case 'chronic':
      case 'unbuffer':
      case 'doas':
      case 'sudo':
        return this.program(
          skipFlags(rest, [
            '-u',
            '-g',
            '-C',
            '-h',
            '-p',
            '-U',
            '-r',
            '-t',
            '-T',
            '-D',
            '-R',
          ]),
          seg,
          strict,
          assigns,
        );
      case 'nice':
        return this.program(skipFlags(rest, ['-n']), seg, strict, assigns);
      case 'caffeinate':
        return this.program(
          skipFlags(rest, ['-t', '-w']),
          seg,
          strict,
          assigns,
        );
      case 'ionice':
        return this.program(
          skipFlags(rest, ['-c', '-n', '-p']),
          seg,
          strict,
          assigns,
        );
      case 'stdbuf':
        return this.program(
          skipFlags(rest, ['-i', '-o', '-e']),
          seg,
          strict,
          assigns,
        );
      case 'time':
        return this.program(
          skipFlags(rest, ['-f', '-o']),
          seg,
          strict,
          assigns,
        );
      case 'timeout': {
        const r = skipFlags(rest, ['-s', '-k', '--signal', '--kill-after']);
        return this.program(r.slice(1), seg, strict, assigns); // r[0] is the duration
      }
      case 'xargs': {
        const {prog, repl, appends} = parseXargs(rest);
        // With a replace string in the program word (`xargs -Ised sed apply`),
        // the input chooses the program: like a computed program name, ask
        // when the line names a gated tool or a changing verb.
        if (
          repl !== null &&
          repl !== '' &&
          prog[0]?.text.includes(repl) &&
          (GATED_NAME.test([this.raw, ...seg.bodies].join('\n')) ||
            prog.some(x => DANGEROUS_VERBS.has(x.text)))
        )
          return this.gate(
            words,
            'xargs supplies the program name from its input',
          );
        const before = this.findings.length;
        this.program(prog, seg, strict, assigns);
        if (this.findings.length > before) return;
        // sed fed by xargs: the input may become its script or an option.
        const pb0 = prog.length > 0 ? basename(prog[0].text) : '';
        if (pb0 === 'sed' || pb0 === 'gsed') {
          const sedWhy = xargsSedRisk(prog.slice(1), repl, appends);
          const all = [this.raw, ...seg.bodies].join('\n');
          if (sedWhy !== null && GATED_NAME.test(all))
            this.gate(
              words,
              `xargs supplies ${sedWhy} from its input in a line that mentions a gated tool`,
            );
          return;
        }
        // xargs always adds words from its input (stdin, a redirect, -a): a
        // gated tool run this way passes only when its verb is in the line.
        const why = xargsRisk(prog, repl);
        if (why !== null)
          return this.gate(words, `xargs supplies ${why} from its input`);
        // A program the hook does not know (a tool manager's `exec`, a task
        // runner) may run whatever xargs feeds it: ask when the line names a
        // gated tool.
        if (
          pb0 !== '' &&
          !KNOWN_PROGRAMS.has(pb0) &&
          !DATA_PROGRAMS.has(pb0) &&
          GATED_NAME.test(this.raw)
        ) {
          this.gate(
            words,
            `xargs runs ${pb0}, which the hook does not know, in a line that mentions a gated tool`,
          );
        }
        return;
      }
      case 'watch':
        return this.command(
          skipFlags(rest, ['-n', '-d', '--interval', '--differences'])
            .map(x => x.text)
            .join(' '),
          strict,
        );
      case 'eval':
        return this.command(rest.map(x => x.text).join(' '), strict);
      case 'nix':
      case 'nix-shell':
      case 'direnv':
        return this.nixLike(words, rest, seg, strict, assigns);
      case 'bun':
        return this.bun(rest, seg, strict, assigns);
      case 'bunx':
      case 'npx':
      case 'pnpx':
        return this.runner(rest, seg, strict, assigns);
      case 'pnpm':
      case 'yarn':
      case 'npm':
        if (rest[0] && ['exec', 'dlx', 'x'].includes(rest[0].text))
          return this.runner(rest.slice(1), seg, strict, assigns);
        if (rest[0] && KNOWN_PROGRAMS.has(basename(rest[0].text)))
          return this.program(rest, seg, strict, assigns); // `pnpm nx ...`
        if (
          rest[0]?.text === 'run' &&
          rest[1] &&
          KNOWN_PROGRAMS.has(basename(rest[1].text))
        )
          return this.program(rest.slice(1), seg, strict, assigns); // `yarn run nx ...`
        return;
      case 'terragrunt':
      case 'terragrunt-local.sh':
        return this.terraform(words, rest, true);
      case 'tofu':
      case 'terraform':
        return this.terraform(words, rest, false);
      case 'terragrunt-bootstrap.sh':
        if (rest.some(x => x.text === 'apply' || x.dynamic))
          this.gate(words, 'applies the bootstrap units');
        return;
      case 'terragrunt-ci.sh':
        if ((assigns.get('MODE') ?? '') !== 'plan')
          this.gate(words, 'the CI plan/apply script, apply unless MODE=plan');
        return;
      case 'nx':
        return this.nx(words, rest);
      case 'gcloud':
        return this.gcloud(words, rest, strict);
      case 'gsutil':
        return this.verbTool(
          words,
          rest,
          strict,
          ['ls', 'cat', 'du', 'stat', 'hash', 'version', 'help'],
          [
            'cp',
            'mv',
            'rm',
            'rsync',
            'mb',
            'rb',
            'setmeta',
            'compose',
            'rewrite',
            'set',
            'ch',
          ],
        );
      case 'bq':
        return this.verbTool(
          words,
          rest,
          strict,
          ['ls', 'show', 'head', 'version', 'help'],
          [
            'mk',
            'rm',
            'load',
            'insert',
            'cp',
            'update',
            'query',
            'extract',
            'truncate',
            'cancel',
            'undelete',
            'set-iam-policy',
            'add-iam-policy-binding',
            'remove-iam-policy-binding',
          ],
        );
      case 'gh':
        return this.gh(words, rest);
      case 'git':
        return this.git(words, rest);
    }
    if (SHELLS.has(name)) return this.shell(words, rest, seg, assigns);
    if (name === 'source' || name === '.')
      return this.source(words, rest, seg, assigns);
    if (name === 'alias') {
      for (const a of rest) {
        const m = a.text.match(/^[^=]+=(.*)$/s);
        if (m && GATED_NAME.test(m[1]))
          this.gate(words, 'an alias for a gated tool');
      }
      return;
    }
    if (CODE_RUNNERS.has(name)) {
      const all = [...words.map(x => x.text), ...seg.bodies].join('\n');
      if (GATED_NAME.test(all))
        this.gate(words, `${name} code that mentions a gated tool`);
      return;
    }
    if (name === 'sed' || name === 'gsed') return this.sed(words, rest, seg);
    if (DATA_PROGRAMS.has(name)) return;
    // Unknown program (find -exec, ssh, direnv exec, tmux, ...): look for a
    // gated program or a command string among its arguments, leniently.
    this.scan(rest);
  }

  // GNU sed runs shell commands: the `e` command (`1e terragrunt apply`, or a
  // bare `e`, which runs the pattern space, so the input is the command) and
  // the `e` flag of `s///e`. Ask when the script may hold either, or comes
  // from a file (`-f`), and the line (heredocs and the input of a pipe
  // included) mentions a gated tool. Other sed scripts are data.
  sed(words: Word[], rest: Word[], seg: Seg): void {
    const {scripts, fromFile} = parseSed(rest);
    const runs =
      fromFile || scripts.some(x => x.dynamic || sedRunsCommand(x.text));
    const all = [this.raw, ...seg.bodies].join('\n');
    if (runs && GATED_NAME.test(all))
      this.gate(
        words,
        'a sed script that can run a command (the e command or flag) in a line that mentions a gated tool',
      );
  }

  // Generic lenient scan of an unknown program's arguments.
  scan(rest: Word[]): void {
    for (let j = 0; j < rest.length; j++) {
      const b = basename(rest[j].text);
      if (
        KNOWN_PROGRAMS.has(b) ||
        SHELLS.has(b) ||
        b === 'sed' ||
        b === 'gsed'
      ) {
        this.program(
          rest.slice(j),
          {words: rest.slice(j), bodies: [], pipedIn: false},
          false,
          new Map(),
        );
        return;
      }
      if (/\s/.test(rest[j].text) && GATED_NAME.test(rest[j].text))
        this.command(rest[j].text, false);
    }
  }

  env(rest: Word[], seg: Seg, strict: boolean): void {
    const assigns = new Map<string, string>();
    let k = 0;
    for (; k < rest.length; k++) {
      const t = rest[k].text;
      if (t === '--') {
        k++;
        break;
      }
      if (['-u', '--unset', '-C', '--chdir', '-P'].includes(t)) {
        k++;
        continue;
      }
      const split = t.match(/^(?:-S|--split-string=?)(.*)$/s);
      if (split) {
        const str = split[1] !== '' ? split[1] : (rest[++k]?.text ?? '');
        const after = rest
          .slice(k + 1)
          .map(x => x.text)
          .join(' ');
        return this.command(`${str} ${after}`, strict);
      }
      if (t.startsWith('-')) continue;
      const m = t.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s);
      if (m) {
        assigns.set(m[1], m[2]);
        continue;
      }
      break;
    }
    this.program(rest.slice(k), seg, strict, assigns);
  }

  // `nix`, `nix-shell` and `direnv` run other commands, and their command
  // lines have too many forms to parse (flags with one or two values,
  // compound short flags, repeated --run, positional program arguments).
  // So no word is classified as subcommand, flag value or installable.
  // Instead every candidate command the line could run is analysed, and the
  // line is gated when any candidate is gated (an over-approximation: a rare
  // harmless form may ask):
  //   (a) every suffix that starts at a known program or shell word, or at a
  //       computed word (`"$TG"`, `$(...)`, a glob), which then gets the
  //       computed-program check;
  //   (b) every word with whitespace, as a command string (`--run 'tofu apply'`);
  //   (c) every installable-like word (`...#attr`, `github:owner/repo`, or a
  //       bare attribute such as `opentofu` in `-p opentofu`) whose attribute
  //       maps to a program (NIX_PROGRAMS or a known program or shell): that
  //       program followed by all later words, `--` removed;
  //   (d) heredoc bodies, as commands;
  //   (e) the name check: any word that is none of the above and mentions a
  //       gated tool (`tofu${IFS}destroy`), and, when no candidate was found
  //       or the line is fed by a pipe or process substitution, the whole
  //       line (nixFallback), which also looks at the line feeding a pipe or
  //       process substitution;
  //   (f) a gated tool (NIX_TOOL) and a changing verb (NIX_CHANGING) both
  //       named anywhere in the line, heredoc bodies included.
  nixLike(
    words: Word[],
    rest: Word[],
    seg: Seg,
    strict: boolean,
    assigns: Map<string, string>,
  ): void {
    let candidates = 0;
    const run = (cmd: Word[]): void => {
      candidates++;
      this.program(cmd, {...seg, words: cmd}, strict, assigns);
    };
    const unchecked: string[] = [];
    for (let j = 0; j < rest.length; j++) {
      const w = rest[j];
      const b = basename(w.text);
      let checked = false;
      if (KNOWN_PROGRAMS.has(b) || SHELLS.has(b) || w.dynamic) {
        checked = true;
        run(rest.slice(j));
      }
      if (/\s/.test(w.text)) {
        checked = true;
        candidates++;
        this.command(w.text, strict);
      }
      const ref = w.text.includes('#')
        ? (w.text.split('#').pop() ?? '')
        : /^github:/.test(w.text) || !w.text.startsWith('-')
          ? w.text
          : '';
      if (ref !== '') {
        const attr = ref.replace(/\^.*$/, '').split(/[./]/).pop() ?? '';
        const prog = NIX_PROGRAMS[attr] ?? attr;
        if (prog !== b && (KNOWN_PROGRAMS.has(prog) || SHELLS.has(prog))) {
          checked = true;
          run([
            {text: prog, dynamic: false, quoted: false},
            ...rest.slice(j + 1).filter(x => x.text !== '--'),
          ]);
        }
      }
      if (!checked) unchecked.push(w.text);
    }
    for (const body of seg.bodies) {
      candidates++;
      this.command(body, true);
    }
    if (GATED_NIX.test(unchecked.join(' '))) {
      return this.gate(
        words,
        'a nix command with a word the hook cannot analyse that mentions a gated tool',
      );
    }
    // (f) the backstop for forms the candidates miss (Nix flags between the
    //     installable and `--`, Nix expressions, package aliases such as
    //     gitMinimal): a gated tool and a changing verb anywhere in the line.
    const tokens = [...words.map(x => x.text), ...seg.bodies]
      .join(' ')
      .split(/[^A-Za-z0-9_-]+/)
      .map(t => t.replace(/^-+/, ''));
    if (
      tokens.some(t => NIX_TOOL.test(t)) &&
      tokens.some(t => NIX_CHANGING.has(t))
    ) {
      return this.gate(
        words,
        'a nix command that names a gated tool and a changing verb',
      );
    }
    if (candidates === 0 || seg.pipedIn || seg.procIn)
      this.nixFallback(words, seg);
  }

  // A nix command the hook could not parse precisely: it asks when any word
  // (an installable's attribute or a `github:owner/repo` included), a heredoc
  // body or the line feeding it through a pipe or process substitution
  // mentions a gated tool.
  nixFallback(words: Word[], seg: Seg): void {
    const own = [...words.map(x => x.text), ...seg.bodies].join(' ');
    if (
      GATED_NIX.test(own) ||
      ((seg.pipedIn || seg.procIn) && GATED_NIX.test(this.raw))
    ) {
      this.gate(
        words,
        'a nix command the hook cannot fully parse that mentions a gated tool',
      );
    }
  }

  bun(
    rest: Word[],
    seg: Seg,
    strict: boolean,
    assigns: Map<string, string>,
  ): void {
    const valued = [
      '--cwd',
      '--env-file',
      '-r',
      '--preload',
      '-c',
      '--config',
      '--tsconfig-override',
      '-d',
      '--define',
      '-l',
      '--loader',
      '--conditions',
    ];
    let k = 0;
    for (; k < rest.length; k++) {
      const t = rest[k].text;
      const inline = t.match(/^--(?:eval|print)=(.*)$/s);
      if (
        inline ||
        /^-[a-zA-Z]*[ep][a-zA-Z]*$/.test(t) ||
        ['--eval', '--print'].includes(t)
      ) {
        const code = inline ? inline[1] : (rest[k + 1]?.text ?? '');
        if (GATED_NAME.test(code))
          this.gate(
            [{text: 'bun', dynamic: false, quoted: false}, ...rest],
            'bun code that mentions a gated tool',
          );
        return;
      }
      if (valued.includes(t)) {
        k++;
        continue;
      }
      if (t.startsWith('-')) continue;
      break;
    }
    const sub = rest[k]?.text;
    if (sub === 'exec')
      return this.command(
        rest
          .slice(k + 1)
          .map(x => x.text)
          .join(' '),
        strict,
      );
    if (sub === 'x')
      return this.runner(rest.slice(k + 1), seg, strict, assigns);
    if (sub === 'run') return this.bun(rest.slice(k + 1), seg, strict, assigns);
    // `bun nx ...`, `bun --bun nx ...`, `bun ./node_modules/.bin/nx`: a package
    // binary or a script; only known programs are analysed further.
    if (sub !== undefined && KNOWN_PROGRAMS.has(basename(sub)))
      this.program(rest.slice(k), seg, strict, assigns);
  }

  runner(
    rest: Word[],
    seg: Seg,
    strict: boolean,
    assigns: Map<string, string>,
  ): void {
    let k = 0;
    for (; k < rest.length; k++) {
      const t = rest[k].text;
      if (t === '--') {
        k++;
        break;
      }
      if (t === '-c' || t === '--call')
        return this.command(rest[k + 1]?.text ?? '', strict);
      if (['-p', '--package'].includes(t)) {
        k++;
        continue;
      }
      if (t.startsWith('-')) continue;
      break;
    }
    const prog = rest.slice(k);
    if (prog[0])
      prog[0] = {...prog[0], text: prog[0].text.replace(/@[^/@]*$/, '')}; // pkg@version
    this.program(prog, seg, strict, assigns);
  }

  shell(
    words: Word[],
    rest: Word[],
    seg: Seg,
    assigns: Map<string, string>,
  ): void {
    for (let k = 0; k < rest.length; k++) {
      const t = rest[k].text;
      if (/^-[a-zA-Z]*c[a-zA-Z]*$/.test(t))
        return this.command(rest[k + 1]?.text ?? '', true);
      if (t === '-o' || t === '+o') {
        k++;
        continue;
      }
      if (t.startsWith('-') || t.startsWith('+')) continue;
      return this.script(words, rest.slice(k), seg, assigns);
    }
    this.stdinCommands(words, seg);
  }

  // `source file` / `. file`.
  source(
    words: Word[],
    rest: Word[],
    seg: Seg,
    assigns: Map<string, string>,
  ): void {
    if (rest.length === 0) return this.stdinCommands(words, seg); // `source <(...)`
    return this.script(words, rest, seg, assigns);
  }

  // A shell or `source` running a file: the repository's own scripts are
  // judged like the script name; stdin and process substitutions are judged
  // as commands the hook cannot see; other files are not followed.
  script(
    words: Word[],
    rest: Word[],
    seg: Seg,
    assigns: Map<string, string>,
  ): void {
    const f = rest[0].text;
    if (/^\/dev\/(stdin|fd\/\d+)$/.test(f) || f === '-')
      return this.stdinCommands(words, seg);
    if (KNOWN_PROGRAMS.has(basename(f)))
      return this.program(rest, seg, true, assigns);
  }

  stdinCommands(words: Word[], seg: Seg): void {
    if (seg.bodies.length > 0) {
      for (const b of seg.bodies) this.command(b, true);
      return;
    }
    // A pipe always asks (`curl ... | sh`); a process substitution asks when
    // the line mentions a gated tool (`source <(direnv hook zsh)` passes).
    if (seg.pipedIn || (seg.procIn && GATED_NAME.test(this.raw)))
      this.gate(
        words,
        'a shell that reads commands from a pipe or a process substitution; the hook cannot see them',
      );
  }

  terraform(words: Word[], rest: Word[], terragrunt: boolean): void {
    if (rest.some(x => ['-h', '-help', '--help'].includes(x.text))) return;
    if (rest.some(x => x.dynamic && !x.text.startsWith('-'))) {
      if (
        rest.some(x => DANGEROUS_VERBS.has(x.text)) ||
        rest.every(x => x.dynamic || x.text.startsWith('-'))
      ) {
        this.gate(words, 'computed arguments to a Terraform-family tool');
        return;
      }
    }
    const pos = rest.filter(x => !x.text.startsWith('-')).map(x => x.text);
    const flags = rest
      .filter(x => x.text.startsWith('-'))
      .map(x => x.text.replace(/^--?/, '').replace(/=.*$/s, ''));
    if (terragrunt) {
      const ex = pos.indexOf('exec');
      const dd = rest.findIndex(x => x.text === '--');
      if (ex >= 0 && dd >= 0) {
        const cmd = rest.slice(dd + 1);
        this.program(
          cmd,
          {words: cmd, bodies: [], pipedIn: false},
          true,
          new Map(),
        );
        return;
      }
    }
    const verbs = [
      'apply',
      'destroy',
      'import',
      'taint',
      'untaint',
      'force-unlock',
      'refresh',
      'test',
    ];
    const v = pos.find(x => verbs.includes(x));
    if (v) return this.gate(words, `${v} changes infrastructure or state`);
    const st = pos.indexOf('state');
    if (
      st >= 0 &&
      pos[st + 1] !== undefined &&
      !['list', 'show', 'pull'].includes(pos[st + 1])
    ) {
      return this.gate(words, `state ${pos[st + 1]} changes state`);
    }
    if (
      pos.includes('init') &&
      flags.some(f => ['migrate-state', 'force-copy'].includes(f))
    ) {
      return this.gate(words, 'init that migrates state');
    }
    const be = pos.indexOf('backend');
    if (
      be >= 0 &&
      ['delete', 'migrate', 'bootstrap'].includes(pos[be + 1] ?? '')
    ) {
      return this.gate(
        words,
        `backend ${pos[be + 1]} changes the state backend`,
      );
    }
    const ws = pos.indexOf('workspace');
    if (ws >= 0 && ['new', 'delete'].includes(pos[ws + 1] ?? ''))
      return this.gate(words, `workspace ${pos[ws + 1]}`);
  }

  nx(words: Word[], rest: Word[]): void {
    const commands = new Set(
      'run run-many affected show graph list report reset init add generate g migrate daemon format format:check format:write release sync sync:check watch exec connect connect-to-nx-cloud view-logs configure-ai-agents mcp import repair login logout record'.split(
        ' ',
      ),
    );
    const targets: Array<{name: string; at: number}> = [];
    for (let k = 0; k < rest.length; k++) {
      const t = rest[k].text;
      if (rest[k].dynamic) {
        if (GATED_NAME.test(t) || /apply|\btg\b/.test(t) || t === '\0') {
          this.gate(words, 'computed Nx target');
          return;
        }
      }
      if (t === '--') break;
      let m: RegExpMatchArray | null;
      if ((m = t.match(/^--?(?:t|targets?)=(.*)$/s))) {
        for (const x of m[1].split(',')) targets.push({name: x, at: k});
      } else if (['-t', '--target', '--targets'].includes(t)) {
        for (
          let j = k + 1;
          j < rest.length && !rest[j].text.startsWith('-');
          j++
        ) {
          for (const x of rest[j].text.split(','))
            targets.push({name: x, at: j});
        }
      } else if (
        !t.startsWith('-') &&
        (m = t.match(/^[^:]*:([^:]+)(?::.*)?$/s))
      ) {
        targets.push({name: m[1], at: k});
      }
    }
    const first = rest.findIndex(x => !x.text.startsWith('-'));
    if (first >= 0) {
      const f = rest[first].text;
      if (f === 'exec' || f === 'watch') {
        const dd = rest.findIndex(x => x.text === '--');
        if (dd >= 0) {
          const cmd = rest.slice(dd + 1);
          this.program(
            cmd,
            {words: cmd, bodies: [], pipedIn: false},
            true,
            new Map(),
          );
        }
        return;
      }
      if (!commands.has(f) && !f.includes(':'))
        targets.push({name: f, at: first}); // `nx apply infra`
    }
    for (const t of targets) {
      if (t.name === 'apply' || t.name === 'bootstrap-apply')
        return this.gate(words, `the ${t.name} target applies infrastructure`);
      if (t.name === 'tg') {
        const args = rest
          .slice(t.at + 1)
          .filter(
            x =>
              !/^--(?:configuration|c|verbose|skip-nx-cache|skipNxCache|no-cloud|outputStyle|output-style)(=|$)/.test(
                x.text,
              ),
          );
        const argStr = args.find(x => x.text.startsWith('--args='));
        const tgArgs = argStr
          ? new Parser(argStr.text.slice('--args='.length)).words()
          : args;
        const before = this.findings.length;
        this.terraform(words, tgArgs, true);
        if (this.findings.length > before) return;
      }
    }
  }

  gcloud(words: Word[], rest: Word[], strict: boolean): void {
    // Values of common flags written with a space are not verbs.
    const valued = new Set(
      '--format --filter --sort-by --region --project --zone --limit --page-size --flatten --location --account --configuration --verbosity --impersonate-service-account --billing-project'.split(
        ' ',
      ),
    );
    const pos: string[] = [];
    for (let k = 0; k < rest.length; k++) {
      const t = rest[k].text;
      if (valued.has(t)) k++;
      else if (!t.startsWith('-')) pos.push(t);
    }
    const mutating = new Set(
      'create delete update deploy set unset enable disable import export patch replace apply start stop restart reset resize move rollback undelete cancel execute submit upload attach detach activate login revoke publish ack rotate destroy restore promote failover install remove add cp mv rm rsync suspend resume sign approve reject'.split(
        ' ',
      ),
    );
    const mutPrefix =
      /^(add|remove|set|update|create|delete|enable|disable|import|export|deploy|rollback|undelete|cancel|restore|attach|detach|revoke|rotate|reset|configure|bind|unbind|migrate|sign|switch|upgrade|activate)-/;
    const read = new Set(
      'describe list get read info version help topic tail search explain ls cat du hash query logs'.split(
        ' ',
      ),
    );
    const readPrefix =
      /^(get|list|describe|print|search|check|lookup|read|test)-/;
    const m = pos.find(x => mutating.has(x) || mutPrefix.test(x));
    if (m)
      return this.gate(
        words,
        `\`${m}\` changes Google Cloud state or local gcloud configuration`,
      );
    if (pos.some(x => read.has(x) || readPrefix.test(x))) return;
    if (
      rest.some(x => ['--version', '--help', '-h'].includes(x.text)) ||
      pos.length === 0
    )
      return;
    if (rest.some(x => x.dynamic))
      return this.gate(words, 'computed gcloud arguments');
    if (strict)
      this.gate(
        words,
        'a gcloud command the hook does not know to be read-only',
      );
  }

  verbTool(
    words: Word[],
    rest: Word[],
    strict: boolean,
    read: string[],
    mutating: string[],
  ): void {
    const pos = rest.filter(x => !x.text.startsWith('-')).map(x => x.text);
    const m = pos.find(x => mutating.includes(x));
    if (m) return this.gate(words, `\`${m}\` changes Google Cloud data`);
    if (pos.length === 0 || read.includes(pos[0]) || pos.includes('get'))
      return;
    if (strict || rest.some(x => x.dynamic))
      this.gate(words, 'a command the hook does not know to be read-only');
  }

  gh(words: Word[], rest: Word[]): void {
    const pos: string[] = [];
    for (let k = 0; k < rest.length; k++) {
      const t = rest[k].text;
      if (['-R', '--repo'].includes(t)) {
        k++;
        continue;
      }
      if (!t.startsWith('-')) pos.push(t);
    }
    const [a, b] = pos;
    if (a === 'api') {
      // Endpoint: the first positional that is not a flag value.
      const apiPos: string[] = [];
      const valued = [
        '-R',
        '--repo',
        '--jq',
        '-q',
        '-H',
        '--header',
        '-t',
        '--template',
        '--hostname',
        '--cache',
        '-p',
        '--preview',
        '-X',
        '--method',
        '-f',
        '-F',
        '--field',
        '--raw-field',
        '--input',
      ];
      for (let k = 0; k < rest.length; k++) {
        const t = rest[k].text;
        if (valued.includes(t)) k++;
        else if (!t.startsWith('-')) apiPos.push(t);
      }
      return this.ghApi(words, rest, apiPos);
    }
    if (
      a === 'pr' &&
      b === 'merge' &&
      rest.some(x => /^--admin(=(?!false$|0$).*)?$/.test(x.text))
    ) {
      return this.gate(
        words,
        'gh pr merge --admin overrides the protect-main ruleset',
      );
    }
    const writes: Record<string, string[]> = {
      workflow: ['run', 'enable', 'disable'],
      secret: ['set', 'delete', 'remove'],
      variable: ['set', 'delete', 'remove'],
      repo: ['delete', 'archive', 'unarchive', 'edit', 'rename'],
      release: ['create', 'delete', 'edit', 'upload', 'delete-asset'],
      run: ['rerun'],
    };
    if (a !== undefined && writes[a]?.includes(b ?? ''))
      return this.gate(
        words,
        `gh ${a} ${b} changes GitHub settings or runs a workflow`,
      );
    if (
      a === 'repo' &&
      b === 'deploy-key' &&
      ['add', 'delete'].includes(pos[2] ?? '')
    )
      return this.gate(words, 'gh repo deploy-key changes access');
    if (
      a === 'alias' &&
      (b === 'import' ||
        (b === 'set' && (pos[3] === '-' || pos[3] === undefined)))
    ) {
      return this.gate(
        words,
        'a gh alias read from a file or stdin; the hook cannot see it',
      );
    }
    if (a === 'alias' && b === 'set') {
      const exp = pos[3] ?? '';
      if (
        exp.startsWith('!') ||
        rest.some(x => x.text === '--shell' || x.text === '-s')
      )
        this.command(exp.replace(/^!/, ''), true);
      else this.gh(words, new Parser(exp).words());
    }
  }

  ghApi(words: Word[], rest: Word[], pos: string[]): void {
    let method: string | null = null;
    let fields = false;
    let mutation = false;
    for (let k = 0; k < rest.length; k++) {
      const t = rest[k].text;
      let m: RegExpMatchArray | null;
      if (t === '-X' || t === '--method')
        method = (rest[++k]?.dynamic ? '?' : rest[k]?.text) ?? '?';
      else if ((m = t.match(/^(?:-X|--method=)(.+)$/s)))
        method = rest[k].dynamic ? '?' : m[1];
      else if (['-f', '-F', '--field', '--raw-field', '--input'].includes(t)) {
        fields = true;
        const v = rest[++k];
        if (
          t === '--input' ||
          (v && /\bmutation\b|^query=@/.test(v.text)) ||
          v?.dynamic
        )
          mutation = true;
      } else if (
        (m = t.match(/^(?:-f|-F|--field=|--raw-field=|--input=)(.+)$/s))
      ) {
        fields = true;
        if (
          t.startsWith('--input') ||
          /\bmutation\b|^query=@/.test(m[1]) ||
          rest[k].dynamic
        )
          mutation = true;
      }
    }
    const endpoint = pos[1] ?? '';
    if (endpoint === 'graphql') {
      if (mutation || (method !== null && method.toUpperCase() !== 'POST'))
        this.gate(words, 'a GraphQL mutation');
      return;
    }
    const effective = (method ?? (fields ? 'POST' : 'GET')).toUpperCase();
    if (effective !== 'GET' && effective !== 'HEAD')
      this.gate(words, `gh api with method ${effective} writes to GitHub`);
  }

  git(words: Word[], rest: Word[]): void {
    let k = 0;
    for (; k < rest.length; k++) {
      const t = rest[k].text;
      if (t === '-c') {
        const v = rest[++k]?.text ?? '';
        const bang = v.match(/^alias\.[^=]*=!(.*)$/s);
        if (bang) this.command(bang[1], true);
        else if (/^remote\.[^=]*\.(mirror|push)=/i.test(v))
          this.gate(words, 'git -c that changes what push sends');
        else if (GATED_NAME.test(v))
          this.gate(words, 'git -c that mentions a gated tool');
        continue;
      }
      if (
        [
          '-C',
          '--git-dir',
          '--work-tree',
          '--namespace',
          '--exec-path',
        ].includes(t)
      ) {
        k++;
        continue;
      }
      if (t.startsWith('-')) continue;
      break;
    }
    if (rest[k]?.text !== 'push') return;
    const args = rest.slice(k + 1);
    if (args.some(x => x.text === '-n' || x.text === '--dry-run')) return;
    const force = args.find(x => {
      const t = x.text;
      if (x.dynamic && t.startsWith('-')) return true; // `-f$(...)`
      if (/^--(force|force-with-lease|mirror|delete|prune)(=|$)/.test(t))
        return true;
      if (/^-[a-zA-Z]+$/.test(t) && /[fd]/.test(t)) return true;
      return !t.startsWith('-') && (t.startsWith('+') || t.startsWith(':'));
    });
    if (force)
      this.gate(
        words,
        `\`${force.text}\` force-pushes or deletes a remote branch`,
      );
  }
}

// Words that name a gated tool or its Nix package (gitMinimal, gitFull, ...).
const NIX_TOOL =
  /^(terragrunt|tofu|opentofu|terraform|gcloud|google-cloud-sdk|gsutil|bq|gh|git([A-Z].*)?)$/;
// Words that make a nix line naming a gated tool ask (rule (f) in nixLike).
const NIX_CHANGING = new Set([
  ...DANGEROUS_VERBS,
  'refresh',
  'test',
  'init',
  'new',
  'migrate',
  'bootstrap',
  'migrate-state',
  'force-copy',
  'rerun',
  'alias',
  'merge',
  'admin',
  'release',
  'workflow',
  'secret',
  'variable',
  'api',
  'repo',
]);

// Nix attribute names whose main program has another name.
const NIX_PROGRAMS: Record<string, string> = {
  opentofu: 'tofu',
  'google-cloud-sdk': 'gcloud',
};

const KNOWN_PROGRAMS = new Set([
  'terragrunt',
  'tofu',
  'terraform',
  'nx',
  'gcloud',
  'gsutil',
  'bq',
  'gh',
  'git',
  'terragrunt-local.sh',
  'terragrunt-bootstrap.sh',
  'terragrunt-ci.sh',
  'env',
  'nix',
  'nix-shell',
  'direnv',
  'bun',
  'bunx',
  'npx',
  'eval',
  'sudo',
  'xargs',
  'timeout',
  'nohup',
]);

function basename(t: string): string {
  const i = t.lastIndexOf('/');
  const b = i >= 0 ? t.slice(i + 1) : t;
  return /^nx\.[cm]?js$/.test(b) ? 'nx' : b;
}

// xargs options, as GNU getopt reads them (BSD's -J, -R, -S included): short
// options that take a value (the rest of the word or the next word), short
// options whose value is optional (only the rest of the word), and long
// options that take a value (after `=` or as the next word). A long option
// may be shortened to any unambiguous prefix.
const XARGS_SHORT_VALUED = 'adEILnPsJRS';
const XARGS_SHORT_OPTIONAL = 'iel';
const XARGS_LONG_VALUED = [
  'arg-file',
  'delimiter',
  'max-args',
  'max-chars',
  'max-procs',
  'process-slot-var',
];

// An xargs command line split into the program it runs (with its arguments),
// the replace string (-I, -J, -i, --replace, short groups such as -rI{} and
// long prefixes such as --repl=@@ included), or null when there is none, and
// whether xargs may still append its input at the end although a replace
// string is set. GNU xargs keeps the last of a replace option and -L, -l,
// --max-lines, or -n/--max-args with a count other than 1 (with a warning),
// so one of those written after it may turn the replace string off; BSD
// xargs keeps both. Such a line is judged both ways, and no count is parsed.
function parseXargs(args: Word[]): {
  prog: Word[];
  repl: string | null;
  appends: boolean;
} {
  let repl: string | null = null;
  let appends = false;
  const done = (prog: Word[]) => ({
    prog,
    repl,
    appends: repl === null || appends,
  });
  for (let k = 0; k < args.length; k++) {
    const t = args[k].text;
    if (t === '--') return done(args.slice(k + 1));
    if (!t.startsWith('-') || t === '-') return done(args.slice(k));
    if (t.startsWith('--')) {
      const m = t.match(/^--([a-z-]+)(?:=(.*))?$/s);
      if (!m) continue;
      const [, name, value] = m;
      if ('replace'.startsWith(name)) {
        repl = value ?? '{}';
        appends = false;
      } else if (
        value === undefined &&
        !'max-lines'.startsWith(name) &&
        XARGS_LONG_VALUED.some(o => o.startsWith(name))
      )
        k++;
      if (
        name.length >= 5 &&
        ('max-lines'.startsWith(name) || 'max-args'.startsWith(name))
      )
        appends = true;
      continue;
    }
    for (let c = 1; c < t.length; c++) {
      const ch = t[c];
      const tail = t.slice(c + 1);
      if (XARGS_SHORT_VALUED.includes(ch)) {
        const value = tail !== '' ? tail : args[++k]?.text;
        if (ch === 'I' || ch === 'J') {
          repl = value ?? null;
          appends = false;
        }
        if (ch === 'L' || ch === 'n') appends = true;
        break;
      }
      if (XARGS_SHORT_OPTIONAL.includes(ch)) {
        if (ch === 'i') {
          repl = tail !== '' ? tail : '{}';
          appends = false;
        }
        if (ch === 'l') appends = true;
        break;
      }
    }
  }
  return done([]);
}

// What xargs could supply to a sed it runs (`args` are sed's arguments), or
// null when its input can only be file operands. With a replace string the
// input lands where that string is written: in the script (`-e`, `-f` value,
// or the first operand when neither is given) it is the script, and in a word
// that starts with it before `--` it may be an option such as `-e`, since GNU
// sed reads options after operands. Without one, xargs appends the input as
// words at the end: the script when the line gives none, and options unless
// the line ends sed's options with `--`.
function xargsSedRisk(
  args: Word[],
  repl: string | null,
  appends: boolean,
): string | null {
  const sed = parseSed(args);
  if (repl !== null && repl !== '') {
    // Before the `--` that ends sed's options, the input may become an
    // option: in a word that starts with it, or anywhere in a word that
    // starts with `-` (`-n{}`, `-{}`, `--ex{}`), except inside an
    // `-i`/`--in-place=` backup suffix, that is when the `i` or the `=`
    // comes before the replace string.
    for (const w of args.slice(0, sed.end)) {
      const t = w.text;
      const at = t.indexOf(repl);
      if (at < 0) continue;
      const head = t.slice(0, at);
      const inPlace = head.match(/^--([a-z-]+)=/);
      const suffix =
        /^-[^-efli][^efli]*i|^-i/.test(head) ||
        (inPlace !== null && 'in-place'.startsWith(inPlace[1]));
      if (at === 0 || (t.startsWith('-') && !suffix))
        return 'the sed script or an option';
    }
    if (sed.scripts.some(w => w.text.includes(repl)))
      return 'the sed script or an option';
    if (sed.scriptFiles.some(f => f.includes(repl)))
      return 'the sed script file';
  }
  if (!appends) return null;
  // Without a replace string xargs appends its input at the end.
  if (sed.scripts.length === 0 && !sed.fromFile) return 'the sed script';
  if (sed.end === args.length) return 'sed options (such as -e)';
  return null;
}

// GNU sed's arguments, read as its getopt does: the script words (the
// `-e`/`--expression` values, or else the first operand), whether a script
// comes from a file (`-f`/`--file`) and the files named, and the index of
// the `--` that ended the options (the length when none did; a `--` that is
// an option's value does not count). Long options may be shortened to any
// unambiguous prefix (`--expr`, `--fil`, `--l`); in a short-option group
// the first of e, f, l takes the rest of the word or the next word, and i
// takes the rest as its backup suffix. A word that holds an option's value
// keeps its `dynamic` mark.
function parseSed(rest: Word[]): {
  scripts: Word[];
  fromFile: boolean;
  scriptFiles: string[];
  end: number;
} {
  const scripts: Word[] = [];
  const operands: Word[] = [];
  let fromFile = false;
  const scriptFiles: string[] = [];
  let end = rest.length;
  for (let k = 0; k < rest.length; k++) {
    const w = rest[k];
    const t = w.text;
    if (t === '--') {
      end = k;
      operands.push(...rest.slice(k + 1));
      break;
    }
    let kind: 'e' | 'f' | 'l' | null = null;
    let value: Word | undefined;
    const long = t.match(/^--([a-z-]+)(?:=(.*))?$/s);
    if (long) {
      const name = long[1];
      // `--f` is ambiguous (`--file`, `--follow-symlinks`); `--l` is not.
      if ('expression'.startsWith(name)) kind = 'e';
      else if (name.length >= 2 && 'file'.startsWith(name)) kind = 'f';
      else if ('line-length'.startsWith(name)) kind = 'l';
      if (long[2] !== undefined) value = {...w, text: long[2]};
    } else if (/^-[a-zA-Z]/.test(t)) {
      const m = t.slice(1).match(/^[^efli]*([efli])(.*)$/s);
      if (m && m[1] !== 'i') {
        kind = m[1] as 'e' | 'f' | 'l';
        if (m[2] !== '') value = {...w, text: m[2]};
      }
    } else {
      operands.push(w);
      continue;
    }
    if (kind === null) continue;
    if (value === undefined && k + 1 < rest.length) {
      value = rest[++k];
    }
    if (kind === 'e' && value !== undefined) scripts.push(value);
    if (kind === 'f') {
      fromFile = true;
      if (value !== undefined) scriptFiles.push(value.text);
    }
  }
  if (scripts.length === 0 && !fromFile && operands.length > 0)
    scripts.push(operands[0]);
  return {scripts, fromFile, scriptFiles, end};
}

const TF_READ = new Set(
  'plan validate output show fmt providers version graph console hcl render find list info help'.split(
    ' ',
  ),
);
const CLOUD_READ = new Set(
  'describe list get read info version help ls cat du stat hash show head logs'.split(
    ' ',
  ),
);
const RUNNERS = new Set(['bun', 'bunx', 'npx', 'pnpx', 'pnpm', 'yarn']);
const RUNNER_WORDS = new Set(['x', 'exec', 'run', 'dlx', '--']);
const WRAPPERS = new Set(
  'env eval sudo doas xargs timeout nohup nice time stdbuf caffeinate ionice chronic unbuffer builtin command exec noglob watch ssh direnv nix nix-shell op script parallel flock'.split(
    ' ',
  ),
);
const VALUED: Record<string, string[]> = {
  terragrunt: [
    '--log-level',
    '--working-dir',
    '--config',
    '--terragrunt-config',
    '--terragrunt-working-dir',
    '--chdir',
  ],
  gcloud:
    '--format --filter --sort-by --region --project --zone --limit --page-size --flatten --location --account --configuration --verbosity --impersonate-service-account --billing-project'.split(
      ' ',
    ),
  git: ['-C', '-c', '--git-dir', '--work-tree', '--namespace'],
  gh: ['-R', '--repo'],
};

// Why a command run by xargs could become a gated one from its input, or null
// when it is one of the read-only forms written in full in the line
// (`xargs grep`, `xargs bunx eslint`,
// `xargs -I{} terragrunt --working-dir {} validate`). xargs appends words
// from its input (stdin, a redirect, -a), so for a gated tool only an
// explicit read-only verb passes.
function xargsRisk(prog: Word[], repl: string | null): string | null {
  if (prog.length === 0) return null; // echo
  const b = basename(prog[0].text);
  if (SHELLS.has(b) || WRAPPERS.has(b)) return `a command line to ${b}`;
  if (RUNNERS.has(b)) {
    let k = 1;
    while (
      k < prog.length &&
      (prog[k].text.startsWith('-') || RUNNER_WORDS.has(prog[k].text))
    )
      k++;
    if (k >= prog.length) return `the program run by ${b}`;
    const next = basename(prog[k].text);
    if (KNOWN_PROGRAMS.has(next) || SHELLS.has(next) || WRAPPERS.has(next))
      return xargsRisk(prog.slice(k), repl);
    return null;
  }
  const family = [
    'terragrunt',
    'terragrunt-local.sh',
    'tofu',
    'terraform',
  ].includes(b)
    ? 'terragrunt'
    : b;
  const valued = VALUED[family] ?? [];
  // Positionals, without flag values; the replace string as a flag value
  // (`--working-dir {}`) is a value too.
  const pos: string[] = [];
  for (let k = 1; k < prog.length; k++) {
    const t = prog[k].text;
    if (valued.includes(t)) {
      k++;
      continue;
    }
    if (t.startsWith('-')) continue;
    const prev = prog[k - 1].text;
    if (t === repl && k > 1 && prev.startsWith('-') && !prev.includes('='))
      continue;
    pos.push(t);
  }
  const verb = pos[0];
  switch (family) {
    case 'terragrunt':
      if (verb === 'state')
        return ['list', 'show', 'pull'].includes(pos[1] ?? '')
          ? null
          : 'a state command';
      return verb !== undefined && verb !== repl && TF_READ.has(verb)
        ? null
        : `the ${b} command`;
    case 'nx': {
      // Only `nx show`, `nx format:check` and `nx run <project>:<read target>`;
      // lists (-t, -p) take more words from the input.
      if (verb === 'show' || verb === 'format:check') return null;
      const m = verb === 'run' ? pos[1]?.match(/^[^:]+:([^:]+)/) : null;
      if (
        m &&
        !['apply', 'bootstrap-apply', 'tg'].includes(m[1]) &&
        pos[1] !== repl
      )
        return null;
      return 'the Nx target or its arguments';
    }
    case 'gcloud':
    case 'gsutil':
    case 'bq':
      for (const p of pos) {
        if (p === repl) return `the ${b} command`;
        if (CLOUD_READ.has(p) || /^(get|list|describe|print|search)-/.test(p))
          return null;
      }
      return `the ${b} command`;
    case 'git':
      return verb === undefined || verb === repl || verb === 'push'
        ? 'git push arguments or the git command'
        : null;
    case 'gh':
      if (
        verb === undefined ||
        pos[1] === undefined ||
        verb === repl ||
        pos[1] === repl
      )
        return 'the gh command';
      if (verb === 'api') return 'gh api arguments';
      if (verb === 'pr' && pos[1] === 'merge')
        return 'gh pr merge flags (--admin)';
      return null;
    case 'terragrunt-bootstrap.sh':
    case 'terragrunt-ci.sh':
      return `arguments to ${b}`;
  }
  return null;
}

// Drop leading flags (and the values of the named flags) up to the program.
function skipFlags(words: Word[], valued: string[]): Word[] {
  let k = 0;
  for (; k < words.length; k++) {
    const t = words[k].text;
    if (t === '--') return words.slice(k + 1);
    if (valued.includes(t)) {
      k++;
      continue;
    }
    if (!t.startsWith('-')) break;
  }
  return words.slice(k);
}

// ------------------------------------------------- the reviewer's issue

// The one GitHub write the hook allows without a prompt (#232): the reviewer
// subagent files an out-of-scope finding as an issue in this repository
// (REVIEW.md, "Severity"; .claude/agents/reviewer.md). It is checked on the
// raw line, apart from the parser above, and only a plain line passes, so a
// gap here can only make the hook ask, never let another command through.
const ISSUE_ENDPOINT = 'repos/matabar/matabar/issues';
const ISSUE_FIELDS = new Set(['title', 'body']);

// The words of a line that is one plain command, or null. Unquoted text may
// hold only letters, digits and `_ . / : = , + % @ -` (a word may not start
// with `=`, which zsh expands) and backslash escapes; single-quoted text
// anything; double-quoted text anything but `$`, backticks and `!`. Any other
// character outside quotes (operators, redirects, expansions, globs, `~`, `#`,
// a newline) returns null.
export function plainWords(line: string): string[] | null {
  const words: string[] = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    if (line[i] === ' ' || line[i] === '\t') {
      i++;
      continue;
    }
    let word = '';
    const start = i;
    while (i < n && line[i] !== ' ' && line[i] !== '\t') {
      const c = line[i];
      if (c === "'") {
        const end = line.indexOf("'", i + 1);
        if (end < 0) return null;
        word += line.slice(i + 1, end);
        i = end + 1;
      } else if (c === '"') {
        i++;
        for (;;) {
          if (i >= n) return null;
          const d = line[i];
          if (d === '"') break;
          if (d === '$' || d === '`' || d === '!') return null;
          if (d === '\\') {
            const e = line[i + 1];
            if (e === undefined) return null;
            if (e === '\n') {
              i += 2;
              continue;
            }
            word += '"\\$`'.includes(e) ? e : `\\${e}`;
            i += 2;
            continue;
          }
          word += d;
          i++;
        }
        i++;
      } else if (c === '\\') {
        const e = line[i + 1];
        if (e === undefined || e === '\n') return null;
        word += e;
        i += 2;
      } else if (/[A-Za-z0-9_./:=,+%@-]/.test(c)) {
        if (c === '=' && i === start) return null;
        word += c;
        i++;
      } else {
        return null;
      }
    }
    words.push(word);
  }
  return words;
}

// Whether the line is exactly the reviewer's issue filing: `gh api` with the
// POST method (or none, when fields make gh send POST), the endpoint
// repos/matabar/matabar/issues and nothing else, a title field, and only
// title and body fields (-f/--raw-field, or -F/--field with a value that does
// not start with `@`, which reads a file or stdin), plus --silent. No --jq:
// gh gives its jq the environment (`$ENV`), so it could print tokens. Any
// other word, flag form or value fails.
export function isIssueFiling(line: string): boolean {
  const w = plainWords(line);
  if (w === null || w[0] !== 'gh' || w[1] !== 'api') return false;
  let endpoint: string | null = null;
  let title = false;
  for (let k = 2; k < w.length; k++) {
    const t = w[k];
    if (t === '-X' || t === '--method') {
      if (w[++k] !== 'POST') return false;
    } else if (t === '-XPOST' || t === '--method=POST') {
      // The same method, attached.
    } else if (
      ['-f', '--raw-field', '-F', '--field'].includes(t) ||
      t.startsWith('--raw-field=') ||
      t.startsWith('--field=')
    ) {
      const attached = t.startsWith('--') && t.includes('=');
      const v = attached ? t.slice(t.indexOf('=') + 1) : w[++k];
      if (v === undefined) return false;
      const eq = v.indexOf('=');
      if (eq < 0) return false;
      const key = v.slice(0, eq);
      if (!ISSUE_FIELDS.has(key)) return false;
      const typed = t === '-F' || t.startsWith('--field');
      if (typed && v.slice(eq + 1).startsWith('@')) return false;
      if (key === 'title') title = true;
    } else if (t === '--silent') {
      // Output only.
    } else if (t.startsWith('-') || endpoint !== null) {
      return false;
    } else {
      endpoint = t;
    }
  }
  return endpoint === ISSUE_ENDPOINT && title;
}

// ---------------------------------------------------------------- main

export function analyse(command: string): {
  findings: Finding[];
  unsure: boolean;
} {
  const a = new Analyser();
  a.command(command, true);
  return {findings: a.findings, unsure: a.unsure};
}

const ROUTE =
  "Gated commands need the owner's explicit approval (AGENTS.md, Approval gate; " +
  'the list and the runbook are in docs/infrastructure/approval-gate.md, Approval gate). ' +
  'Only the owner approves this prompt; an agent never approves it for them.';

type Decision = 'allow' | 'ask' | 'deny';

// The entry points (CLAUDE_CODE_ENTRYPOINT) whose permission prompt shows on
// the owner's own screen: `claude` started in a terminal, and the VS Code
// extension. Only there does a gated command get `ask`.
export const PROMPTING_ENTRYPOINTS = ['cli', 'claude-vscode'];

// Why the owner may not see this session's permission prompt, or null when
// the prompt shows on the owner's own screen
// (docs/infrastructure/approval-gate.md, "Under Remote Control", #524). A
// session the Remote Control bridge drives (a CLAUDE_CODE_BRIDGE_* variable),
// a desktop app session (the app hosts Remote Control, and on 2026-12-19 a
// prompt it raised was answered off the Mac), and a session whose entry point
// is missing or unknown all count: when in doubt, refuse. A cloud session
// (CLAUDE_CODE_REMOTE=true) runs off the owner's machine without the owner's
// credentials and is left as it was (null). Globals: none. Arguments: env,
// the hook's environment. Returns the clause for the reason, or null.
export function unseenPrompt(
  env: Record<string, string | undefined>,
): string | null {
  if (Object.keys(env).some(k => k.startsWith('CLAUDE_CODE_BRIDGE_')))
    return 'is driven over Remote Control';
  if (env.CLAUDE_CODE_REMOTE === 'true') return null;
  const entry = env.CLAUDE_CODE_ENTRYPOINT ?? '';
  if (entry === 'claude-desktop')
    return 'runs in the Claude desktop app, which also serves Remote Control';
  if (!PROMPTING_ENTRYPOINTS.includes(entry))
    return entry === ''
      ? 'has no CLAUDE_CODE_ENTRYPOINT'
      : `runs from the entry point ${JSON.stringify(entry)}`;
  return null;
}

function decide(decision: Decision, reason: string): void {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: decision,
        permissionDecisionReason: reason,
      },
    }),
  );
}

// ------------------------------------------------------- decision log

// The decision log (docs/infrastructure/approval-gate.md, "Decision log"):
// one JSON line per decision in this file under the checkout, gitignored.
export const LOG_PATH = join('.claude', 'logs', 'approval-gate.jsonl');

// Environment variables that tell how the session was started. Only these
// names are logged, never the whole environment: none of them holds a token.
export const LOG_ENV = [
  'CLAUDECODE',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_VERSION',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_SESSION_ATTENDED',
  'CLAUDE_CODE_REMOTE',
  'CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE',
  'CLAUDE_CODE_CCR_SURFACE',
  'CLAUDE_CODE_BRIDGE_CHILD_HELD_TO_AUTO',
  'CLAUDE_CODE_DESKTOP_APP_VERSION',
  'CLAUDE_AGENT_SDK_VERSION',
  'CLAUDE_CODE_HOSTED_DESKTOP',
  'CLAUDE_CODE_PROJECTS_SESSION',
  'CLAUDE_PROJECT_DIR',
  'MATABAR_DEV_SHELL',
  'TERM_PROGRAM',
];

// Why the hook decided, as logged: a fixed word, never the reason text,
// which quotes the command (and an error message may too).
export type LogReason =
  | 'gated' // the command runs a gated tool
  | 'unparsed' // part could not be parsed and it mentions a gated tool
  | 'reviewer-issue' // the reviewer subagent's issue filing
  | 'unreadable-input' // the hook input could not be read
  | 'analysis-error'; // the analysis failed on a command naming a gated tool

// One log line: the time, the decision (`block` for an exit 2), the kind of
// reason, every field of the hook input except the tool input, the
// command's SHA-256 and length, and the allowlisted environment. Neither the
// command nor any text quoting it (the reason, an error) is logged: no
// pattern finds every secret a command can carry (`gh secret set X -b
// value`, a URL with a password), and the session transcript at
// `transcript_path` already records the command and the reason under
// `tool_use_id`.
export function logLine(
  decision: Decision | 'block',
  reason: LogReason,
  input: Record<string, unknown> | null,
  command: string,
  env: Record<string, string | undefined>,
): string {
  const rest: Record<string, unknown> = {...(input ?? {})};
  delete rest.tool_input;
  const vars: Record<string, string> = {};
  for (const name of LOG_ENV) {
    const value = env[name];
    if (value !== undefined) vars[name] = value;
  }
  return `${JSON.stringify({
    time: new Date().toISOString(),
    decision,
    reason,
    input: input === null ? null : rest,
    command_sha256: createHash('sha256').update(command).digest('hex'),
    command_length: command.length,
    env: vars,
  })}\n`;
}

// Appends the line the function builds to the checkout's log (owner-only
// file). A failure, in building the line or in writing it, is reported on
// stderr and never changes the decision.
function writeLog(root: string | null, line: () => string): void {
  if (root === null) return;
  try {
    const path = join(root, LOG_PATH);
    mkdirSync(dirname(path), {recursive: true, mode: 0o700});
    appendFileSync(path, line(), {mode: 0o600});
  } catch (err) {
    process.stderr.write(
      `approval-gate hook could not write its decision log (the decision stands): ${err}\n`,
    );
  }
}

// The checkout of this repository the session works in: the project
// directory's, else the working directory's. Null outside one.
function checkout(cwd: string): string | null {
  const project = process.env.CLAUDE_PROJECT_DIR ?? '';
  return (
    (project !== '' ? repoRoot(join(project, 'x')) : null) ??
    repoRoot(join(cwd, 'x'))
  );
}

if (import.meta.main) {
  let command = '';
  let input: Awaited<ReturnType<typeof readInput>>;
  try {
    input = await readInput();
  } catch (err) {
    // Without its input the hook cannot tell what runs: block.
    const reason = `approval-gate hook could not read its input, so the command is blocked: ${err}`;
    writeLog(checkout(process.cwd()), () =>
      logLine('block', 'unreadable-input', null, '', process.env),
    );
    process.stderr.write(`${reason}\n`);
    process.exit(2);
  }
  const raw = input as Record<string, unknown>;
  let root: string | null = null;
  try {
    const ti = input.tool_input ?? {};
    command = typeof ti.command === 'string' ? ti.command : '';
    root = checkout(input.cwd ?? process.cwd());
    const answer = (
      decision: Decision,
      reason: string,
      kind: LogReason,
    ): void => {
      decide(decision, reason);
      writeLog(root, () => logLine(decision, kind, raw, command, process.env));
    };
    // Only the checked-in reviewer subagent files issues; the main session
    // and every other agent still get the prompt for the same line.
    if (
      root !== null &&
      input.agent_type === 'reviewer' &&
      isIssueFiling(command)
    ) {
      answer(
        'allow',
        "Approval gate: the reviewer's issue filing in this repository (a plain gh api POST to repos/matabar/matabar/issues with title and body fields) needs no approval; see docs/infrastructure/approval-gate.md.",
        'reviewer-issue',
      );
    } else if (root !== null && command !== '') {
      const {findings, unsure} = analyse(command);
      let reason: string | null = null;
      let kind: LogReason = 'gated';
      if (findings.length > 0) {
        reason = `Approval gate: this runs ${findings.join('; ')}. ${ROUTE}`;
      } else if (unsure && GATED_NAME.test(command)) {
        kind = 'unparsed';
        reason = `Approval gate: part of this command could not be parsed and it mentions a gated tool, so it is treated as gated. ${ROUTE}`;
      }
      if (reason !== null) {
        const mode =
          (input as {permission_mode?: string}).permission_mode ?? 'default';
        const unseen = unseenPrompt(process.env);
        const terminal =
          'the owner runs the command in a terminal (for example `bun --bun nx run infra:bootstrap-apply` from the repository root), or in a `claude` session started in a terminal, and approves the prompt there.';
        if (mode === 'bypassPermissions' || mode === 'dontAsk') {
          answer(
            'deny',
            `${reason} This session runs in ${mode} mode, where no approval prompt is shown, so the hook refuses it: ` +
              (unseen === null
                ? 'ask the owner to run the command, or to switch the session to a mode that prompts (default, acceptEdits, plan or auto) and approve it there.'
                : `it also ${unseen}, where a prompt may be answered without the owner seeing it, so ${terminal}`),
            kind,
          );
        } else if (unseen !== null) {
          answer(
            'deny',
            `${reason} This session ${unseen}, where the permission prompt can be answered without the owner seeing it, so the hook refuses it: ${terminal}`,
            kind,
          );
        } else {
          answer('ask', reason, kind);
        }
      }
    }
  } catch (err) {
    if (GATED_NAME.test(command)) {
      const reason = `approval-gate hook error on a command that mentions a gated tool, so it is blocked: ${err}`;
      writeLog(root, () =>
        logLine('block', 'analysis-error', raw, command, process.env),
      );
      process.stderr.write(`${reason}\n`);
      process.exit(2);
    }
    process.stderr.write(
      `approval-gate hook error (command not gated): ${err}\n`,
    );
  }
}
