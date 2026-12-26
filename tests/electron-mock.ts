// Test double only: this is not encryption and never reads production credentials.
export const safeStorage = {
    isEncryptionAvailable: () => !(globalThis as any).__storageUnavailable,
    encryptString: (value: string) => Buffer.from("test-provider:" + value),
    decryptString: (value: Buffer) => {
        if (!value.toString().startsWith("test-provider:")) throw new Error("Invalid test payload");
        return value.toString().slice(14);
    }
};
