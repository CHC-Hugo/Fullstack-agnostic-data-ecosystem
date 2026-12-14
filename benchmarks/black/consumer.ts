/** Observable output of the Black CLI. Diagnostic text varies by runtime. */
export function observe(result: { status: number; stdout: string; stderr?: string }) {
  return { exit: result.status, stdout: result.stdout };
}
