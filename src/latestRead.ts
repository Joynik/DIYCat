// Ignore obsolete replies, including errors, when the window loses focus or a newer read starts.
export function latestRead<T>(apply: (value: T) => void, fail: (error: unknown) => void) {
    let generation = 0;
    function cancel() {
        generation += 1;
    }
    async function run(load: () => Promise<T>) {
        const request = ++generation;
        try {
            const result = await load();
            if (request === generation) {
                apply(result);
            }
        } catch (error) {
            if (request === generation) {
                fail(error);
            }
        }
    }
    return { run, cancel };
}
