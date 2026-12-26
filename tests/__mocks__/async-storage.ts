const memory = new Map<string, string>();

const AsyncStorage = {
  async getItem(key: string): Promise<string | null> {
    return memory.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    memory.set(key, value);
  },
  async removeItem(key: string): Promise<void> {
    memory.delete(key);
  },
  async multiRemove(keys: string[]): Promise<void> {
    for (const k of keys) memory.delete(k);
  },
  async clear(): Promise<void> {
    memory.clear();
  },
};

export default AsyncStorage;
