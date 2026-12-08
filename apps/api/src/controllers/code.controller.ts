import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../middleware/error';

// Wandbox API — free, no API key required
const WANDBOX_URL = 'https://wandbox.org/api/compile.json';
const WANDBOX_LIST_URL = 'https://wandbox.org/api/list.json';
const COMPILER_CACHE_TTL_MS = 60 * 60 * 1000;

interface CompilerSpec {
  compiler: string;
  filename: string;
  wandboxLang: string;
}

// Updated live compiler defaults + Wandbox language names for dynamic resolution
const COMPILER_MAP: Record<string, CompilerSpec> = {
  javascript: { compiler: 'nodejs-20.17.0', filename: 'main.js', wandboxLang: 'JavaScript' },
  typescript: { compiler: 'typescript-5.6.2', filename: 'main.ts', wandboxLang: 'TypeScript' },
  python: { compiler: 'cpython-3.14.10', filename: 'main.py', wandboxLang: 'Python' },
  java: { compiler: 'openjdk-jdk-22+36', filename: 'Main.java', wandboxLang: 'Java' },
  cpp: { compiler: 'gcc-13.2.0', filename: 'main.cpp', wandboxLang: 'C++' },
  c: { compiler: 'gcc-13.2.0-c', filename: 'main.c', wandboxLang: 'C' },
  go: { compiler: 'go-1.27.4', filename: 'main.go', wandboxLang: 'Go' },
  rust: { compiler: 'rust-1.100.0', filename: 'main.rs', wandboxLang: 'Rust' },
};

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  node: 'javascript',
  ts: 'typescript',
  py: 'python',
  'c++': 'cpp',
};

let resolvedCompilersCache: Record<string, string> | null = null;
let cacheExpiresAt = 0;

async function resolveCompiler(language: string, forceRefresh = false): Promise<string> {
  const spec = COMPILER_MAP[language];
  if (!spec) return '';

  if (forceRefresh || !resolvedCompilersCache || Date.now() > cacheExpiresAt) {
    try {
      const listRes = await fetch(WANDBOX_LIST_URL);
      if (listRes.ok) {
        const list = (await listRes.json()) as Array<{ name: string; language: string }>;
        const nextCache: Record<string, string> = {};
        for (const [key, cfg] of Object.entries(COMPILER_MAP)) {
          const candidates = list.filter((entry) => entry.language === cfg.wandboxLang);
          // Prefer stable non-head release (avoid python2.7-head or nightly head unless no release exists)
          const preferred =
            candidates.find((c) => !c.name.includes('head') && !c.name.includes('2.7')) ||
            candidates[0];
          nextCache[key] = preferred?.name || cfg.compiler;
        }
        resolvedCompilersCache = nextCache;
        cacheExpiresAt = Date.now() + COMPILER_CACHE_TTL_MS;
      }
    } catch {
      // Keep fallback defaults if Wandbox list endpoint fails
    }
  }

  return resolvedCompilersCache?.[language] || spec.compiler;
}

function prepareSourceForWandbox(language: string, sourceCode: string): string {
  // Wandbox saves Java files as prog.java, so `public class Main` fails unless non-public
  if (language === 'java') {
    return sourceCode.replace(/\bpublic\s+((?:final\s+)?class\s+(?!prog\b))/g, '$1');
  }
  return sourceCode;
}

async function runOnWandbox(
  code: string,
  compiler: string,
  stdin: string,
): Promise<{ ok: boolean; status: number; text?: string; json?: any }> {
  const res = await fetch(WANDBOX_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      compiler,
      stdin,
      'compiler-option-raw': '',
      'runtime-option-raw': '',
      save: false,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => 'Unknown error');
    return { ok: false, status: res.status, text };
  }
  const json = (await res.json()) as any;
  return { ok: true, status: res.status, json };
}

// ===== POST /code/submit — Submit code for execution =====
export async function submitCode(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    const { sourceCode, language, stdin } = req.body as {
      sourceCode: string;
      language: string;
      stdin?: string;
    };

    const normalizedLang = LANGUAGE_ALIASES[language?.trim().toLowerCase() || ''] || language?.trim().toLowerCase() || '';

    if (!sourceCode?.trim()) throw ApiError.badRequest('Source code is required');
    if (!normalizedLang || !COMPILER_MAP[normalizedLang]) {
      throw ApiError.badRequest('Unsupported language');
    }

    const preparedCode = prepareSourceForWandbox(normalizedLang, sourceCode);
    let compiler = await resolveCompiler(normalizedLang);
    let exec = await runOnWandbox(preparedCode, compiler, stdin || '');

    // If Wandbox updated a compiler tag, refresh list and retry once
    if (!exec.ok && exec.status === 400) {
      compiler = await resolveCompiler(normalizedLang, true);
      exec = await runOnWandbox(preparedCode, compiler, stdin || '');
    }

    // Retry once on transient Wandbox container fork error (exit code 126)
    if (exec.ok && Number(exec.json?.status) === 126) {
      exec = await runOnWandbox(preparedCode, compiler, stdin || '');
    }

    if (!exec.ok) {
      throw ApiError.badRequest(`Code execution service error: ${exec.status} ${exec.text}`);
    }

    const result = exec.json;
    const exitCode = Number(result.status ?? -1);
    const isSuccess = exitCode === 0 && !result.signal && !result.compiler_error;

    let statusDesc = 'Unknown';
    if (result.signal) {
      statusDesc = `Runtime Error (${result.signal})`;
    } else if (result.compiler_error) {
      statusDesc = 'Compilation Error';
    } else if (isSuccess) {
      statusDesc = 'Accepted';
    } else {
      statusDesc = `Runtime Error (exit code ${exitCode})`;
    }

    res.json({
      token: '', // Wandbox is synchronous, no token needed
      status: statusDesc,
      stdout: result.program_output || '',
      stderr: result.program_error || '',
      compileOutput: result.compiler_message || result.compiler_error || result.compiler_output || '',
      time: null,
      memory: null,
    });
  } catch (error) {
    next(error);
  }
}

// ===== GET /code/status/:token — Poll for execution results =====
// Wandbox is synchronous so this just returns a completed status
export async function getSubmissionStatus(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = req.user;
    if (!user) throw ApiError.unauthorized();

    // With Wandbox, results are returned synchronously in submitCode.
    // This endpoint is kept for API compatibility.
    res.json({
      token: req.params.token || '',
      status: 'Completed',
      stdout: '',
      stderr: '',
      compileOutput: '',
      time: null,
      memory: null,
    });
  } catch (error) {
    next(error);
  }
}

// ===== GET /code/languages — List available languages =====
export async function getLanguages(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.json({
      languages: Object.entries(COMPILER_MAP).map(([name, { compiler }]) => ({
        name,
        id: compiler,
      })),
    });
  } catch (error) {
    next(error);
  }
}
