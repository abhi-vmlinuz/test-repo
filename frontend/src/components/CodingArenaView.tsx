import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import Editor from '@monaco-editor/react';
import { API, toast } from '../App';
import { renderMarkdown } from '@/lib/markdown';
import { M3eButton } from '@m3e/react/button';
import { InlineLoading } from '@/components/Loading';
import {
    Play,
    Cloud,
    CheckCircle2,
    XCircle,
    Copy,
    Check,
    ChevronDown,
    ChevronUp,
    ChevronLeft,
    ChevronRight,
    Settings,
    Maximize2,
    Minimize2,
    Trash2,
    FileCode,
    Plus,
    AlertCircle,
    RefreshCw
} from '@/components/MaterialIcons';

interface TestCase {
    id?: number;
    input: string;
    expected: string;
    points: number;
    is_hidden: boolean;
}

interface TestResult {
    id: number;
    status: string;
    passed?: boolean;
    points: number;
    earned_points?: number;
    is_hidden: boolean;
    runtime_ms?: number;
    memory_kb?: number;
    stdout?: string;
    expected?: string;
    input?: string;
    error_message?: string;
}

interface EvaluationResult {
    submission_id?: string;
    status: string;
    score: number;
    max_score: number;
    all_passed: boolean;
    flag?: string;
    compile_error?: string;
    total_runtime_ms?: number;
    max_memory_kb?: number;
    test_cases: TestResult[];
    mode?: string;
}

interface CodingSubmission {
    id: string;
    status: string;
    score: number;
    max_score: number;
    source_code: string;
    language: string;
    created_at: string;
}

interface CodingArenaViewProps {
    challenge: any;
    user: any;
    onRefreshChallenge?: () => void;
}

// Judge0 is the only executor for both Run and Submit, so these are the
// versions that actually run the code. They are NOT the docker image versions.
const JUDGE0_RUNTIME_LABEL: Record<string, string> = {
    c: 'C (GCC 9.2)',
    cpp: 'C++ (GCC 9.2)',
    python: 'Python 3.8',
    java: 'Java 13',
    javascript: 'Node.js 12',
    go: 'Go 1.13',
    rust: 'Rust 1.40',
};

const MONACO_LANGUAGE: Record<string, string> = {
    c: 'c',
    cpp: 'cpp',
    python: 'python',
    java: 'java',
    javascript: 'javascript',
    go: 'go',
    rust: 'rust',
};

const DEFAULT_STARTER_CODE: Record<string, string> = {
    c: `#include <stdio.h>
#include <stdlib.h>

// Implement your solution here
int main() {
    int n, target;
    if (scanf("%d", &n) != 1) return 0;
    int *arr = (int *)malloc(n * sizeof(int));
    for (int i = 0; i < n; i++) {
        scanf("%d", &arr[i]);
    }
    scanf("%d", &target);
    // TODO: Implement binary search
    int ans = -1;
    printf("%d\\n", ans);
    free(arr);
    return 0;
}
`,
    cpp: `#include <iostream>
#include <vector>

using namespace std;

// Implement your solution here
int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);

    int n, target;
    if (!(cin >> n)) return 0;
    vector<int> arr(n);
    for (int i = 0; i < n; i++) {
        cin >> arr[i];
    }
    cin >> target;
    // TODO: Implement logic
    int ans = -1;
    cout << ans << "\\n";
    return 0;
}
`,
    python: `import sys

def solve():
    # Implement your solution here
    input_data = sys.stdin.read().split()
    if not input_data:
        return
    n = int(input_data[0])
    arr = [int(x) for x in input_data[1:n+1]]
    target = int(input_data[n+1])
    # TODO: Implement binary search
    ans = -1
    print(ans)

if __name__ == "__main__":
    solve()
`,
    java: `import java.util.*;
import java.io.*;

public class Main {
    public static void main(String[] args) throws IOException {
        Scanner sc = new Scanner(System.in);
        // Implement your solution here
    }
}
`,
    javascript: `const fs = require('fs');

function main() {
    const input = fs.readFileSync(0, 'utf-8');
    // Implement your solution here
}

main();
`,
    go: `package main

import (
	"bufio"
	"fmt"
	"os"
)

func main() {
	scanner := bufio.NewScanner(os.Stdin)
	for scanner.Scan() {
			// Implement your solution here
	}
	fmt.Println()
}
`,
    rust: `use std::io::{self, Read};

fn main() {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    // Implement your solution here
}
`
};

export default function CodingArenaView({ challenge, user, onRefreshChallenge }: CodingArenaViewProps) {
    const challengeLanguage = (challenge.language || 'c').toLowerCase();
    const detectLanguage = (raw: string): string => {
        const l = (raw || 'c').toLowerCase();
        if (l.includes('py')) return 'python';
        if (l.includes('cpp') || l.includes('c++')) return 'cpp';
        if (l.includes('java') && !l.includes('javascript')) return 'java';
        if (l.includes('javascript') || l.includes('node') || l === 'js') return 'javascript';
        if (l.includes('go') || l.includes('golang')) return 'go';
        if (l.includes('rust')) return 'rust';
        if (l === 'c' || l.includes('gcc')) return 'c';
        return 'c';
    };
    const [selectedLanguage, setSelectedLanguage] = useState<string>(detectLanguage(challengeLanguage));

    const initialCode = challenge.starter_code || challenge.starterCode || DEFAULT_STARTER_CODE[selectedLanguage] || DEFAULT_STARTER_CODE.c;
    const [sourceCode, setSourceCode] = useState<string>(initialCode);

    // Left Column Sub-tabs: 'description' | 'examples' | 'constraints' | 'notes'
    const [leftTab, setLeftTab] = useState<'description' | 'examples' | 'constraints' | 'notes'>('description');

    // Middle Column Console: output only. A coding challenge has no pod to
    // attach a terminal to; Judge0 is the executor for both Run and Submit.
    const [consoleTab, setConsoleTab] = useState<'output'>('output');
    const [isConsoleCollapsed, setIsConsoleCollapsed] = useState(false);
    const [consoleLogs, setConsoleLogs] = useState<string[]>([
        'Ready. Click "Run Code" to test visible cases, or "Submit Solution" for official evaluation.'
    ]);

    // Right Column Tabs: 'test_cases' | 'submissions'
    const [rightMainTab, setRightMainTab] = useState<'test_cases' | 'submissions'>('test_cases');
    // Right Column Sub-tabs under Test Cases: 'run_code' | 'custom_input'
    const [rightSubTab, setRightSubTab] = useState<'run_code' | 'custom_input'>('run_code');
    const [customInput, setCustomInput] = useState<string>('');

    // Accordion expand states for test cases
    const [expandedCases, setExpandedCases] = useState<Record<number, boolean>>({ 0: true, 1: true });

    // Execution & Evaluation
    const [isRunning, setIsRunning] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [evaluationResult, setEvaluationResult] = useState<EvaluationResult | null>(null);

    // Submissions
    const [submissions, setSubmissions] = useState<CodingSubmission[]>([]);
    const [loadingSubmissions, setLoadingSubmissions] = useState(false);

    // Copy states
    const [copiedMap, setCopiedMap] = useState<Record<string, boolean>>({});

    // Fullscreen editor
    const [isEditorFullscreen, setIsEditorFullscreen] = useState(false);
    const arenaContainerRef = useRef<HTMLDivElement>(null);

    // Editor settings
    const [fontSize, setFontSize] = useState<number>(13);
    const [wordWrap, setWordWrap] = useState<'on' | 'off'>('off');
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const settingsRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (settingsRef.current && !settingsRef.current.contains(event.target as Node)) {
                setIsSettingsOpen(false);
            }
        };
        if (isSettingsOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isSettingsOpen]);

    // Resizable Console Height
    const [consoleHeight, setConsoleHeight] = useState(300);
    const [isDraggingConsole, setIsDraggingConsole] = useState(false);
    const dragStartYRef = useRef(0);
    const dragStartHeightRef = useRef(300);

    const handleConsoleMouseDown = (e: React.MouseEvent) => {
        e.preventDefault();
        setIsDraggingConsole(true);
        dragStartYRef.current = e.clientY;
        dragStartHeightRef.current = consoleHeight;

        const onMouseMove = (moveEvent: MouseEvent) => {
            const delta = dragStartYRef.current - moveEvent.clientY;
            const newHeight = Math.max(120, Math.min(window.innerHeight - 200, dragStartHeightRef.current + delta));
            setConsoleHeight(newHeight);
            setIsConsoleCollapsed(false);
        };

        const onMouseUp = () => {
            setIsDraggingConsole(false);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    };

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            if (arenaContainerRef.current?.requestFullscreen) {
                arenaContainerRef.current.requestFullscreen().catch(() => {
                    setIsEditorFullscreen(true);
                });
            } else {
                setIsEditorFullscreen(true);
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen().catch(() => {
                    setIsEditorFullscreen(false);
                });
            } else {
                setIsEditorFullscreen(false);
            }
        }
    };

    useEffect(() => {
        const handleFullscreenChange = () => {
            setIsEditorFullscreen(!!document.fullscreenElement);
        };
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    useEffect(() => {
        fetchSubmissions();
    }, [challenge.id]);

    const fetchSubmissions = async () => {
        setLoadingSubmissions(true);
        try {
            const res = await axios.get(`${API}/challenges/${challenge.id}/coding-submissions`);
            if (res.data && Array.isArray(res.data)) {
                setSubmissions(res.data);
            }
        } catch (e) {
            console.error('Failed to load coding submissions:', e);
        } finally {
            setLoadingSubmissions(false);
        }
    };

    const handleCopy = (text: string, key: string) => {
        navigator.clipboard.writeText(text);
        setCopiedMap((prev) => ({ ...prev, [key]: true }));
        setTimeout(() => setCopiedMap((prev) => ({ ...prev, [key]: false })), 1500);
    };

    const toggleCaseExpand = (index: number) => {
        setExpandedCases((prev) => ({ ...prev, [index]: !prev[index] }));
    };

    const getFilename = () => {
        switch (selectedLanguage) {
            case 'python': return 'solution.py';
            case 'cpp': return 'main.cpp';
            case 'java': return 'Main.java';
            case 'javascript': return 'solution.js';
            case 'go': return 'main.go';
            case 'rust': return 'main.rs';
            default: return 'main.c';
        }
    };

    // Run Code against sample test cases or custom input
    const handleRunCode = async () => {
        setIsRunning(true);
        setIsConsoleCollapsed(false);
        setConsoleTab('output');
        setConsoleLogs(['Compiling and executing code...']);

        try {
            const res = await axios.post(`${API}/challenges/${challenge.id}/coding-run`, {
                source_code: sourceCode,
                language: selectedLanguage,
                stdin: rightSubTab === 'custom_input' ? customInput : undefined
            });

            const data = res.data;
            const results = data.results;
            const logs: string[] = [];

            if (data.pending) {
                logs.push('The grader did not answer. Nothing was recorded - try again.');
                setConsoleLogs(logs);
                toast.error('Grader unavailable');
                return;
            }

            if (results?.compile_error || results?.status === 'compile_error') {
                logs.push('Compilation Error:');
                if (results?.compile_error) logs.push(results.compile_error);
            } else {
                logs.push('Code compiled successfully.');
            }

            if (results) {
                setEvaluationResult(results);
                logs.push('Running against sample test cases...');
                if (results.test_cases) {
                    results.test_cases.forEach((tc: any, i: number) => {
                        // runtime_ms is 0 for a compile error; do not invent a
                        // duration, it hides the fact that nothing ran.
                        const runtime = tc.runtime_ms != null ? ` (${tc.runtime_ms} ms)` : '';
                        logs.push(`Test Case ${i + 1}: ${tc.status}${runtime}`);
                        if (tc.stdout) {
                            logs.push(`  Output: ${tc.stdout.trim()}`);
                        }
                    });
                }
                if (results.all_passed) {
                    logs.push('✔ All visible test cases passed!');
                }
            } else {
                logs.push(data.stdout || '(Program completed with no output)');
                if (data.stderr) logs.push(`STDERR: ${data.stderr}`);
            }

            setConsoleLogs(logs);
            if (results?.compile_error) {
                toast.error('Compilation Error');
            } else {
                toast.success('Run finished');
            }
        } catch (err: any) {
            const msg = err.response?.data?.detail || 'Execution error';
            setConsoleLogs(['Compilation / Execution Failed:', msg]);
            toast.error(msg);
        } finally {
            setIsRunning(false);
        }
    };

    // Submit Solution for authoritative Judge0 scoring
    const handleSubmitSolution = async () => {
        setIsSubmitting(true);
        setIsConsoleCollapsed(false);
        setConsoleTab('output');
        setConsoleLogs(['Submitting solution to Judge0 evaluation queue...']);

        try {
            const res = await axios.post(`${API}/challenges/${challenge.id}/coding-submit`, {
                source_code: sourceCode,
                language: selectedLanguage,
            });

            const result: EvaluationResult = res.data;
            setEvaluationResult(result);
            fetchSubmissions();

            const logs: string[] = [];
            if (result.status === 'Compile Error' || result.status === 'compile_error' || result.compile_error) {
                logs.push('Compilation Error:');
                if (result.compile_error) logs.push(result.compile_error);
                toast.error('Compilation Error');
            } else {
                logs.push('Code compiled successfully.');
                logs.push(`Evaluation Status: ${result.status}`);
                logs.push(`Score: ${result.score} / ${result.max_score} points`);
                if (result.total_runtime_ms) logs.push(`Total Runtime: ${result.total_runtime_ms} ms`);

                // LeetCode-style per-case verdicts. Hidden cases show only
                // pass/fail: their input, expected output and stdout are
                // masked by the backend, and showing any of it would turn the
                // problem into trial and error.
                if (result.test_cases?.length) {
                    logs.push('');
                    logs.push('Per-case results:');
                    result.test_cases.forEach((tc, i) => {
                        const verdict = tc.passed ? 'PASSED' : 'FAILED';
                        const label = tc.is_hidden ? `Test ${i + 1} (hidden)` : `Test ${i + 1}`;
                        logs.push(
                            `  ${verdict}  ${label}  ${tc.runtime_ms ?? 0} ms  ${tc.memory_kb ?? 0} KB`
                        );
                    });
                }

                if (result.all_passed) {
                    logs.push('🎉 All test cases passed! Full score awarded.');
                    if (result.flag) logs.push(`FLAG: ${result.flag}`);
                    toast.success(`Accepted! +${result.score} PTS`);
                    if (onRefreshChallenge) onRefreshChallenge();
                } else {
                    logs.push('Some test cases failed.');
                    toast.warning(`Verdict: ${result.status} (${result.score}/${result.max_score} pts)`);
                }
            }
            setConsoleLogs(logs);
        } catch (err: any) {
            const msg = err.response?.data?.detail || 'Submission failed';
            setConsoleLogs(['Submission Failed:', msg]);
            toast.error(msg);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Extract test cases from challenge
    const testCases: TestCase[] = (() => {
        let raw = challenge.test_cases || challenge.testCases || [];
        if (typeof raw === 'string') {
            try {
                raw = JSON.parse(raw);
            } catch {
                raw = [];
            }
        }
        return Array.isArray(raw) ? raw : [];
    })();

    const visibleTestCases = testCases.filter((t) => !t.is_hidden);

    // Merge evaluation results with visible test cases BY ID, not by index.
    // Judge0 evaluates every case, hidden ones included, so the result array
    // is longer than the visible list and index i means different things in
    // each. Matching by id is the only correct join.
    const evalById = new Map<number, TestResult>();
    (evaluationResult?.test_cases || []).forEach((tc, i) => {
        evalById.set(tc.id ?? i + 1, tc);
    });

    const mergedTestCases = visibleTestCases.map((tc, idx) => {
        const evalTc = evalById.get(tc.id ?? idx + 1);
        return {
            ...tc,
            status: evalTc ? evalTc.status : undefined,
            userOutput: evalTc ? evalTc.stdout : undefined,
            passed: evalTc ? evalTc.passed : undefined,
        };
    });

    const isSolved = challenge.user_progress?.solved || evaluationResult?.all_passed;

    return (
        <div
            ref={arenaContainerRef}
            className={`flex flex-col ${
                isEditorFullscreen
                    ? 'fixed inset-0 z-[99999] w-screen h-screen m-0 p-0 rounded-none border-0'
                    : 'h-[calc(100vh-4.8rem)] w-full rounded-xl border border-[var(--m3e-outline-variant)]/40 shadow-sm'
            } bg-[var(--m3e-surface)] text-[var(--m3e-on-surface)] overflow-hidden font-sans coding-arena ${
                isDraggingConsole ? 'select-none cursor-row-resize' : ''
            }`}
        >
            {/* 3-COLUMN WORKSPACE */}
            <div className="flex-1 flex flex-col lg:flex-row min-h-0 divide-y lg:divide-y-0 lg:divide-x divide-[var(--m3e-on-surface)]/0.2">
                {/* ======================================================== */}
                {/* COLUMN 1: PROBLEM DETAILS (Left Column, ~28% width) */}
                {/* ======================================================== */}
                <div className="lg:w-[28%] flex flex-col min-h-0 bg-[var(--m3e-surface)] overflow-y-auto">
                    {/* Header: Badges + Title */}
                    <div className="p-4 border-b border-[var(--m3e-outline-variant)]/40 space-y-2.5">
                        <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                {challenge.difficulty || 'Easy'}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono text-[var(--m3e-on-surface)] bg-[var(--app-surface-2)] border border-[var(--m3e-outline-variant)]/40">
                                {challenge.points || 100} points
                            </span>
                            {isSolved && (
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Solved
                                </span>
                            )}
                        </div>

                        <h1 className="text-xl font-bold tracking-tight text-[var(--m3e-on-surface)]">
                            {challenge.title}
                        </h1>
                    </div>

                    {/* Sub-tabs: Description | Examples | Constraints | Notes */}
                    <div className="flex items-center border-b border-[var(--m3e-outline-variant)]/40 px-3 bg-[var(--app-surface-1)]">
                        {(['description', 'examples', 'constraints', 'notes'] as const).map((tab) => (
                            <button
                                key={tab}
                                onClick={() => setLeftTab(tab)}
                                className={`px-3 py-2 text-xs font-medium capitalize border-b-2 transition-all ${
                                    leftTab === tab
                                        ? 'border-blue-600 text-blue-600 font-semibold'
                                        : 'border-transparent text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                                }`}
                            >
                                {tab}
                            </button>
                        ))}
                    </div>

                    {/* Tab Content */}
                    <div className="flex-1 p-4 space-y-4 overflow-y-auto text-xs text-[var(--m3e-on-surface)]">
                        {leftTab === 'description' && (
                            <div className="space-y-4">
                                {challenge.description && (
                                    <div 
                                        className="markdown-body text-xs text-[var(--m3e-on-surface)] leading-relaxed"
                                        dangerouslySetInnerHTML={renderMarkdown(challenge.description)}
                                    />
                                )}

                                {/* Examples inside Description view */}
                                {visibleTestCases.slice(0, 2).map((tc, idx) => (
                                    <div key={idx} className="space-y-2 pt-2">
                                        <h3 className="font-semibold text-[var(--m3e-on-surface)]">Example {idx + 1}</h3>
                                        {/* Input Box */}
                                        <div className="bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-lg p-3 space-y-1">
                                            <div className="flex items-center justify-between text-[var(--m3e-on-surface-variant)]">
                                                <span>Input</span>
                                                <button
                                                    onClick={() => handleCopy(tc.input, `in-${idx}`)}
                                                    className="flex items-center gap-1 text-[11px] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors"
                                                >
                                                    {copiedMap[`in-${idx}`] ? (
                                                        <Check className="w-3 h-3 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="w-3 h-3" />
                                                    )}
                                                    <span>{copiedMap[`in-${idx}`] ? 'Copied' : 'Copy'}</span>
                                                </button>
                                            </div>
                                            <pre className="!bg-[var(--m3e-surface)] !p-2 !rounded border border-[var(--m3e-outline-variant)]/40 font-mono text-[var(--m3e-on-surface)] text-xs whitespace-pre-wrap">{tc.input}</pre>
                                        </div>
                                        {/* Output Box */}
                                        <div className="bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-lg p-3 space-y-1">
                                            <div className="flex items-center justify-between text-[var(--m3e-on-surface-variant)]">
                                                <span>Output</span>
                                                <button
                                                    onClick={() => handleCopy(tc.expected, `out-${idx}`)}
                                                    className="flex items-center gap-1 text-[11px] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] transition-colors"
                                                >
                                                    {copiedMap[`out-${idx}`] ? (
                                                        <Check className="w-3 h-3 text-emerald-600" />
                                                    ) : (
                                                        <Copy className="w-3 h-3" />
                                                    )}
                                                    <span>{copiedMap[`out-${idx}`] ? 'Copied' : 'Copy'}</span>
                                                </button>
                                            </div>
                                            <pre className="!bg-[var(--m3e-surface)] !p-2 !rounded border border-[var(--m3e-outline-variant)]/40 font-mono text-[var(--m3e-on-surface)] text-xs whitespace-pre-wrap">{tc.expected}</pre>
                                        </div>
                                    </div>
                                ))}

                                {/* Constraints */}
                                <div className="space-y-2 pt-3 border-t border-[var(--m3e-outline-variant)]/40">
                                    <h3 className="font-semibold text-[var(--m3e-on-surface)]">Constraints</h3>
                                    <ul className="space-y-1 text-[var(--m3e-on-surface-variant)] list-disc list-inside font-mono text-[11px]">
                                        <li>1 ≤ n ≤ 10⁵</li>
                                        <li>-10⁹ ≤ arr[i] ≤ 10⁹</li>
                                        <li>-10⁹ ≤ target ≤ 10⁹</li>
                                        <li>Time limit: {challenge.time_limit_ms || 2000} ms</li>
                                        <li>Memory limit: {challenge.memory_limit_mb || 128} MB</li>
                                    </ul>
                                </div>
                            </div>
                        )}

                        {leftTab === 'examples' && (
                            <div className="space-y-4">
                                {visibleTestCases.map((tc, idx) => (
                                    <div key={idx} className="space-y-2">
                                        <h3 className="font-semibold text-[var(--m3e-on-surface)]">Example {idx + 1}</h3>
                                        <div className="bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-lg p-3 space-y-1">
                                            <div className="flex items-center justify-between text-[var(--m3e-on-surface-variant)]">
                                                <span>Input</span>
                                                <button
                                                    onClick={() => handleCopy(tc.input, `ex-in-${idx}`)}
                                                    className="flex items-center gap-1 text-[11px] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                                >
                                                    {copiedMap[`ex-in-${idx}`] ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                                    <span>Copy</span>
                                                </button>
                                            </div>
                                            <pre className="!bg-[var(--m3e-surface)] !p-2 !rounded border border-[var(--m3e-outline-variant)]/40 font-mono text-[var(--m3e-on-surface)] text-xs whitespace-pre-wrap">{tc.input}</pre>
                                        </div>
                                        <div className="bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-lg p-3 space-y-1">
                                            <div className="flex items-center justify-between text-[var(--m3e-on-surface-variant)]">
                                                <span>Expected Output</span>
                                                <button
                                                    onClick={() => handleCopy(tc.expected, `ex-out-${idx}`)}
                                                    className="flex items-center gap-1 text-[11px] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]"
                                                >
                                                    {copiedMap[`ex-out-${idx}`] ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                                    <span>Copy</span>
                                                </button>
                                            </div>
                                            <pre className="!bg-[var(--m3e-surface)] !p-2 !rounded border border-[var(--m3e-outline-variant)]/40 font-mono text-[var(--m3e-on-surface)] text-xs whitespace-pre-wrap">{tc.expected}</pre>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {leftTab === 'constraints' && (
                            <div className="space-y-3">
                                <h3 className="font-semibold text-[var(--m3e-on-surface)]">Execution Constraints</h3>
                                <div className="p-3 bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-lg space-y-2 font-mono text-xs text-[var(--m3e-on-surface)]">
                                    <p>• Time Limit: <span className="text-blue-600 font-medium">{challenge.time_limit_ms || 2000} ms</span> per test case</p>
                                    <p>• Memory Limit: <span className="text-blue-600 font-medium">{challenge.memory_limit_mb || 128} MB</span></p>
                                    <p>• Input Format: Read from Standard Input (<code className="text-emerald-700 font-medium">stdin</code>)</p>
                                    <p>• Output Format: Write to Standard Output (<code className="text-emerald-700 font-medium">stdout</code>)</p>
                                </div>
                            </div>
                        )}

                        {leftTab === 'notes' && (
                            <div className="space-y-3">
                                <h3 className="font-semibold text-[var(--m3e-on-surface)]">Notes & Hints</h3>
                                <p className="text-[var(--m3e-on-surface-variant)] leading-relaxed">
                                    You can test your solution with the built-in terminal or by running sample cases. When using C/C++, all compiler warnings are treated seriously and <code className="text-[var(--m3e-on-surface)] font-medium">-O2</code> optimization is applied.
                                </p>
                            </div>
                        )}
                    </div>
                </div>

                {/* ======================================================== */}
                {/* COLUMN 2: CODE EDITOR & OUTPUT/TERMINAL (~44% width) */}
                {/* ======================================================== */}
                <div className="lg:w-[44%] flex flex-col min-h-0 bg-[var(--m3e-surface)]">
                    {/* Editor Header Bar */}
                    <div className="flex items-center justify-between px-3 py-2 bg-[var(--app-surface-1)] border-b border-[var(--m3e-outline-variant)]/40">
                        <div className="flex items-center gap-1.5">
                            {/* Active Tab */}
                            <div className="flex items-center gap-2 px-3 py-1 bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 rounded text-xs font-mono text-[var(--m3e-on-surface)] shadow-xs">
                                <FileCode className="w-3.5 h-3.5 text-[var(--m3e-on-surface-variant)]" />
                                <span>{getFilename()}</span>
                            </div>
                            <button
                                className="p-1 text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] rounded hover:bg-[var(--app-surface-3)] transition-colors"
                                title="New file"
                            >
                                <Plus className="w-3.5 h-3.5" />
                            </button>
                        </div>

                        <div className="flex items-center gap-2">
                            {/* Challenge Language Badge */}
                            <span className="px-2.5 py-1 text-xs font-mono font-medium bg-[var(--app-surface-2)] text-[var(--m3e-on-surface)] border border-[var(--m3e-outline-variant)]/40 rounded">
                                {JUDGE0_RUNTIME_LABEL[selectedLanguage] || JUDGE0_RUNTIME_LABEL.c}
                            </span>

                            {/* Settings Icon & Popover */}
                            <div className="relative" ref={settingsRef}>
                                <button
                                    onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                                    className={`p-1.5 rounded transition-colors ${
                                        isSettingsOpen
                                            ? 'bg-[var(--app-surface-3)] text-[var(--m3e-on-surface)]'
                                            : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] hover:bg-[var(--app-surface-3)]'
                                    }`}
                                    title="Editor Settings"
                                >
                                    <Settings className="w-3.5 h-3.5" />
                                </button>

                                {isSettingsOpen && (
                                    <div className="absolute right-0 mt-2 w-56 bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 rounded-lg shadow-lg z-50 p-3 space-y-3 text-xs">
                                        <div className="font-semibold text-[var(--m3e-on-surface)] pb-1 border-b border-[var(--m3e-outline-variant)]/30">
                                            Editor Settings
                                        </div>
                                        <div>
                                            <label className="text-[var(--m3e-on-surface-variant)] block mb-1.5 font-medium">Font Size</label>
                                            <div className="grid grid-cols-4 gap-1">
                                                {[12, 13, 14, 16].map((sz) => (
                                                    <button
                                                        key={sz}
                                                        onClick={() => setFontSize(sz)}
                                                        className={`py-1 text-center font-mono rounded border transition-colors ${
                                                            fontSize === sz
                                                                ? 'bg-blue-50 border-blue-500 text-blue-700 font-semibold'
                                                                : 'bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] hover:bg-[var(--app-surface-2)]'
                                                        }`}
                                                    >
                                                        {sz}px
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div>
                                            <label className="text-[var(--m3e-on-surface-variant)] block mb-1.5 font-medium">Word Wrap</label>
                                            <div className="grid grid-cols-2 gap-1">
                                                {(['off', 'on'] as const).map((mode) => (
                                                    <button
                                                        key={mode}
                                                        onClick={() => setWordWrap(mode)}
                                                        className={`py-1 text-center capitalize rounded border transition-colors ${
                                                            wordWrap === mode
                                                                ? 'bg-blue-50 border-blue-500 text-blue-700 font-semibold'
                                                                : 'bg-[var(--app-surface-1)] border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] hover:bg-[var(--app-surface-2)]'
                                                        }`}
                                                    >
                                                        {mode}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Fullscreen Toggle */}
                            <button
                                onClick={toggleFullscreen}
                                className="p-1.5 text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] rounded hover:bg-[var(--app-surface-3)] transition-colors"
                                title={isEditorFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                            >
                                {isEditorFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                            </button>
                        </div>
                    </div>

                    {/* Monaco Editor Pane */}
                    <div className="flex-1 min-h-[260px] relative bg-[var(--m3e-surface)]">
                        <Editor
                            height="100%"
                            language={MONACO_LANGUAGE[selectedLanguage] || 'c'}
                            theme="vs"
                            value={sourceCode}
                            onChange={(val) => setSourceCode(val || '')}
                            options={{
                                fontSize,
                                wordWrap,
                                fontFamily: 'Source Code Pro, Menlo, Monaco, "Courier New", monospace',
                                minimap: { enabled: false },
                                scrollBeyondLastLine: false,
                                lineNumbers: 'on',
                                renderLineHighlight: 'all',
                                bracketPairColorization: { enabled: true },
                                tabSize: 4,
                                automaticLayout: true,
                            }}
                        />
                    </div>

                    {/* Resizable Divider Handle */}
                    <div
                        onMouseDown={handleConsoleMouseDown}
                        className={`h-2.5 bg-[var(--app-surface-2)] hover:bg-blue-500/20 cursor-row-resize transition-colors flex items-center justify-center border-t border-b border-[var(--m3e-outline-variant)]/40 select-none group ${
                            isDraggingConsole ? 'bg-blue-500/30' : ''
                        }`}
                        title="Drag upwards/downwards to resize terminal"
                    >
                        <div className="w-10 h-1 rounded-full bg-[var(--m3e-on-surface)]/0.3 group-hover:bg-blue-600 transition-colors" />
                    </div>

                    {/* Bottom Console Panel: Output | Terminal ($HOME) */}
                    <div
                        style={{ height: isConsoleCollapsed ? '36px' : `${consoleHeight}px` }}
                        className="flex flex-col bg-[var(--m3e-surface)] transition-[height] duration-75 min-h-[36px]"
                    >
                        {/* Console Header */}
                        <div className="flex items-center justify-between px-3 bg-[var(--app-surface-1)] border-b border-[var(--m3e-outline-variant)]/40 h-9 shrink-0">
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => {
                                        setConsoleTab('output');
                                        setIsConsoleCollapsed(false);
                                    }}
                                    className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors ${
                                        consoleTab === 'output' && !isConsoleCollapsed
                                            ? 'border-blue-600 text-blue-600 font-semibold'
                                            : 'border-transparent text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                                    }`}
                                >
                                    Output
                                </button>
                            </div>

                            <div className="flex items-center gap-2">
                                {consoleTab === 'output' && (
                                    <button
                                        onClick={() => setConsoleLogs(['Cleared.'])}
                                        className="flex items-center gap-1 px-2 py-0.5 text-[11px] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] hover:bg-[var(--app-surface-3)] rounded transition-colors"
                                        title="Clear Output"
                                    >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Clear</span>
                                    </button>
                                )}

                                <button
                                    onClick={() => setIsConsoleCollapsed(!isConsoleCollapsed)}
                                    className="p-1 text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] rounded hover:bg-[var(--app-surface-3)] transition-colors"
                                    title={isConsoleCollapsed ? 'Expand Console' : 'Collapse Console'}
                                >
                                    {isConsoleCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                            </div>
                        </div>

                        {/* Console Body */}
                        {!isConsoleCollapsed && (
                            <div className="flex-1 min-h-0 relative bg-[var(--m3e-surface)]">
                                {/* Output Tab */}
                                <div
                                    className={`h-full w-full overflow-y-auto p-3 font-mono text-xs ${
                                        consoleTab === 'output' ? 'block' : 'hidden'
                                    }`}
                                >
                                    <div className="space-y-1">
                                        {consoleLogs.map((log, i) => {
                                            const isSuccess = log.includes('passed') || log.includes('successfully') || log.includes('Passed');
                                            const isError = log.includes('Error') || log.includes('Failed') || log.includes('STDERR');
                                            return (
                                                <p
                                                    key={i}
                                                    className={`${
                                                        isSuccess
                                                            ? 'text-emerald-600 font-medium'
                                                            : isError
                                                            ? 'text-red-600 font-medium'
                                                            : 'text-[var(--m3e-on-surface)]'
                                                    }`}
                                                >
                                                    {log}
                                                </p>
                                            );
                                        })}
                                    </div>
                                </div>

                            </div>
                        )}
                    </div>
                </div>

                {/* ======================================================== */}
                {/* COLUMN 3: TEST CASES & SUBMISSIONS (~28% width) */}
                {/* ======================================================== */}
                <div className="lg:w-[28%] flex flex-col min-h-0 bg-[var(--m3e-surface)]">
                    {/* Header Tabs: Test Cases | Submissions */}
                    <div className="flex items-center border-b border-[var(--m3e-outline-variant)]/40 px-3 bg-[var(--app-surface-1)]">
                        <button
                            onClick={() => setRightMainTab('test_cases')}
                            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-all ${
                                rightMainTab === 'test_cases'
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                            }`}
                        >
                            Test Cases
                        </button>
                        <button
                            onClick={() => setRightMainTab('submissions')}
                            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-all flex items-center gap-1.5 ${
                                rightMainTab === 'submissions'
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                            }`}
                        >
                            <span>Submissions</span>
                            {submissions.length > 0 && (
                                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[var(--app-surface-3)] text-[var(--m3e-on-surface)] font-mono">
                                    {submissions.length}
                                </span>
                            )}
                        </button>
                    </div>

                    {/* Sub-tabs under Test Cases: Run Code | Custom Input */}
                    {rightMainTab === 'test_cases' && (
                        <div className="flex items-center gap-4 px-4 py-2 border-b border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] text-xs font-medium">
                            <button
                                onClick={() => setRightSubTab('run_code')}
                                className={`${
                                    rightSubTab === 'run_code' ? 'text-blue-600 font-semibold' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                                }`}
                            >
                                Run Code
                            </button>
                            <button
                                onClick={() => setRightSubTab('custom_input')}
                                className={`${
                                    rightSubTab === 'custom_input' ? 'text-blue-600 font-semibold' : 'text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]'
                                }`}
                            >
                                Custom Input
                            </button>
                        </div>
                    )}

                    {/* Content Section */}
                    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
                        {rightMainTab === 'test_cases' ? (
                            rightSubTab === 'run_code' ? (
                                <div className="space-y-4">
                                    <div>
                                        <h2 className="text-sm font-bold text-[var(--m3e-on-surface)]">Sample Test Cases</h2>
                                        <p className="text-xs text-[var(--m3e-on-surface-variant)]">Run your code against the visible test cases.</p>
                                    </div>

                                    {/* Test Case Cards List */}
                                    <div className="space-y-3">
                                        {mergedTestCases.map((tc, idx) => {
                                            const isExpanded = expandedCases[idx] ?? true;
                                            return (
                                                <div
                                                    key={idx}
                                                    className="bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 rounded-lg overflow-hidden shadow-xs"
                                                >
                                                    {/* Card Header */}
                                                    <div
                                                        onClick={() => toggleCaseExpand(idx)}
                                                        className="flex items-center justify-between p-3 cursor-pointer hover:bg-[var(--app-surface-1)] transition-colors select-none"
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            <span
                                                                className={`w-2 h-2 rounded-full ${
                                                                    tc.passed === true
                                                                        ? 'bg-emerald-500'
                                                                        : tc.passed === false
                                                                        ? 'bg-red-500'
                                                                        : 'bg-[var(--m3e-on-surface)]/0.4'
                                                                }`}
                                                            />
                                                            <span className="font-semibold text-xs text-[var(--m3e-on-surface)]">
                                                                Test Case {idx + 1}
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center gap-2">
                                                            {tc.passed !== undefined && (
                                                                <span
                                                                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                                                        tc.passed
                                                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                            : 'bg-red-50 text-red-700 border border-red-200'
                                                                    }`}
                                                                >
                                                                    {tc.passed ? 'Passed' : 'Failed'}
                                                                </span>
                                                            )}
                                                            <button className="text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)]">
                                                                {isExpanded ? (
                                                                    <ChevronUp className="w-3.5 h-3.5" />
                                                                ) : (
                                                                    <ChevronDown className="w-3.5 h-3.5" />
                                                                )}
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {/* Card Body */}
                                                    {isExpanded && (
                                                        <div className="p-3 pt-0 space-y-2.5 text-xs font-mono border-t border-[var(--m3e-outline-variant)]/30 bg-[var(--app-surface-1)]/50">
                                                            <div>
                                                                <span className="text-[11px] text-[var(--m3e-on-surface-variant)] block mb-1">
                                                                    Input (stdin)
                                                                </span>
                                                                <pre className="!bg-[var(--m3e-surface)] !p-2.5 !rounded !border !border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] whitespace-pre-wrap">
                                                                    {tc.input}
                                                                </pre>
                                                            </div>

                                                            <div>
                                                                <span className="text-[11px] text-[var(--m3e-on-surface-variant)] block mb-1">
                                                                    Expected Output
                                                                </span>
                                                                <pre className="!bg-[var(--m3e-surface)] !p-2.5 !rounded !border !border-[var(--m3e-outline-variant)]/40 text-[var(--m3e-on-surface)] whitespace-pre-wrap">
                                                                    {tc.expected}
                                                                </pre>
                                                            </div>

                                                            {tc.userOutput !== undefined && (
                                                                <div>
                                                                    <span className="text-[11px] text-[var(--m3e-on-surface-variant)] block mb-1">
                                                                        Your Output
                                                                    </span>
                                                                    <pre
                                                                        className={`!p-2.5 !rounded-md !border text-xs font-mono whitespace-pre-wrap ${
                                                                            tc.passed
                                                                                ? 'passed-output !border-emerald-300 !bg-emerald-50/80 !text-emerald-950 font-semibold'
                                                                                : 'failed-output !border-red-300 !bg-red-50/80 !text-red-950 font-semibold'
                                                                        }`}
                                                                    >
                                                                        {tc.userOutput || '(empty output)'}
                                                                    </pre>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                /* Custom Input Tab */
                                <div className="space-y-3">
                                    <h2 className="text-sm font-bold text-[var(--m3e-on-surface)]">Custom Stdin</h2>
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">
                                        Type inputs to feed into <code className="text-blue-600 font-medium">stdin</code> when clicking "Run Code".
                                    </p>
                                    <textarea
                                        value={customInput}
                                        onChange={(e) => setCustomInput(e.target.value)}
                                        placeholder="5&#10;1 2 3 4 5&#10;3"
                                        rows={8}
                                        className="w-full bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/60 rounded-lg p-3 text-xs font-mono text-[var(--m3e-on-surface)] focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                </div>
                            )
                        ) : (
                            /* Submissions History Tab */
                            <div className="space-y-3">
                                <h2 className="text-sm font-bold text-[var(--m3e-on-surface)]">Submission History</h2>
                                {loadingSubmissions ? (
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">Loading submissions...</p>
                                ) : submissions.length === 0 ? (
                                    <p className="text-xs text-[var(--m3e-on-surface-variant)]">No submissions yet for this problem.</p>
                                ) : (
                                    <div className="space-y-2">
                                        {submissions.map((sub) => (
                                            <div
                                                key={sub.id}
                                                className="p-3 bg-[var(--app-surface-1)] border border-[var(--m3e-outline-variant)]/40 rounded-lg space-y-1.5 text-xs font-mono"
                                            >
                                                <div className="flex items-center justify-between">
                                                    <span
                                                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                                            sub.status === 'Accepted'
                                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                                : 'bg-red-50 text-red-700 border border-red-200'
                                                        }`}
                                                    >
                                                        {sub.status}
                                                    </span>
                                                    <span className="text-[var(--m3e-on-surface-variant)] font-medium">
                                                        {sub.score}/{sub.max_score} pts
                                                    </span>
                                                </div>
                                                <div className="flex items-center justify-between text-[11px] text-[var(--m3e-on-surface-variant)] pt-1">
                                                    <span>{new Date(sub.created_at).toLocaleTimeString()}</span>
                                                    <button
                                                        onClick={() => {
                                                            setSourceCode(sub.source_code);
                                                            if (sub.language) setSelectedLanguage(sub.language);
                                                            toast.success('Restored code to editor');
                                                        }}
                                                        className="text-blue-600 hover:underline font-medium"
                                                    >
                                                        Restore Code
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Bottom Sticky Action Bar */}
                    <div className="p-3 bg-[var(--app-surface-1)] border-t border-[var(--m3e-outline-variant)]/40 flex items-center justify-between gap-3">
                        {/* Run Code Button */}
                        <div className="flex-1">
                            <M3eButton
                                variant="outlined"
                                onClick={handleRunCode}
                                disabled={isRunning || isSubmitting}
                                className="w-full"
                            >
                                {isRunning ? <InlineLoading size={14} /> : 'Run Code'}
                            </M3eButton>
                        </div>

                        {/* Submit Solution Button */}
                        <div className="flex-1">
                            <M3eButton
                                variant="filled"
                                onClick={handleSubmitSolution}
                                disabled={isRunning || isSubmitting}
                                className="w-full"
                            >
                                {isSubmitting ? 'Grading...' : 'Submit Solution'}
                            </M3eButton>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
