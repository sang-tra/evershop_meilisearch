import {
  Meilisearch,
  type EnqueuedTaskPromise,
  type Index,
  type RecordAny,
  type Task
} from 'meilisearch';
import { getMeilisearchConfig } from './config.js';

// Default waitTask timeout is 5s, too short for big document batches.
const WAIT = { timeout: 10 * 60 * 1000 };

/** Waits for the task and throws when Meilisearch reports it failed (waitTask itself does not). */
async function done(promise: EnqueuedTaskPromise): Promise<Task> {
  const task = await promise.waitTask(WAIT);
  if (task.status === 'failed') {
    throw new Error(
      `Meilisearch task ${task.uid} (${task.type}) failed: ${task.error?.message ?? 'unknown error'}`
    );
  }
  return task;
}

/**
 * Thin wrapper around the Meilisearch client. Every write waits for its task to
 * finish, so callers can rely on the index being updated when the promise resolves.
 */
export class MeiliSearchService {
  private client: Meilisearch | undefined;

  constructor(
    private readonly host?: string,
    private readonly apiKey?: string
  ) {}

  getClient(): Meilisearch {
    if (!this.client) {
      const config = getMeilisearchConfig();
      const host = this.host || config.host;
      if (!host) {
        throw new Error(
          'Meilisearch host is missing. Set system.meilisearch.host in config or EVERSHOP_MEILISEARCH_HOST in .env'
        );
      }
      this.client = new Meilisearch({
        host,
        apiKey: this.apiKey || config.apiKey,
        timeout: config.timeout
      });
    }
    return this.client;
  }

  async getIndex({ name }: { name: string }): Promise<Index<RecordAny>> {
    return this.getClient().getIndex(name);
  }

  /** Resolves to null instead of throwing when the index does not exist. */
  async findIndex(name: string): Promise<Index<RecordAny> | null> {
    try {
      return await this.getClient().getIndex(name);
    } catch (e: any) {
      if (e?.cause?.code === 'index_not_found') {
        return null;
      }
      throw e;
    }
  }

  async getIndexs(pagination?: { offset?: number; limit?: number }) {
    return this.getClient().getIndexes(pagination);
  }

  async createIndex({
    name,
    options
  }: {
    name: string;
    options?: { primaryKey?: string };
  }) {
    return done(this.getClient().createIndex(name, options));
  }

  async updateIndex({
    name,
    options
  }: {
    name: string;
    options: { primaryKey?: string };
  }) {
    return done(this.getClient().updateIndex(name, options));
  }

  async updateSettingsOfIndex({
    name,
    settings
  }: {
    name: string;
    settings: Record<string, any>;
  }) {
    return done(this.getClient().index(name).updateSettings(settings));
  }

  async deleteIndex(name: string) {
    return done(this.getClient().deleteIndex(name));
  }

  async deleteIndexIfExists(name: string): Promise<boolean> {
    return this.getClient().deleteIndexIfExists(name);
  }

  async searchDocuments<T extends RecordAny = RecordAny>({
    indexName,
    query,
    options = {}
  }: {
    indexName: string;
    query: string;
    options?: Record<string, any>;
  }) {
    return this.getClient().index<T>(indexName).search(query, options);
  }

  async createDocuments({
    indexName,
    payload
  }: {
    indexName: string;
    payload: RecordAny[];
  }) {
    return done(this.getClient().index(indexName).addDocuments(payload));
  }

  async updateDocuments({
    indexName,
    payload
  }: {
    indexName: string;
    payload: RecordAny[];
  }) {
    // addDocuments replaces a document that has the same primary key
    return this.createDocuments({ indexName, payload });
  }

  async deleteDocumentById({
    indexName,
    id
  }: {
    indexName: string;
    id: string | number;
  }) {
    return done(this.getClient().index(indexName).deleteDocument(id));
  }

  async deleteDocumentsByIndexName({ name }: { name: string }) {
    return done(this.getClient().index(name).deleteAllDocuments());
  }
}

/** Shared instance; the client is created on first use, not at import time. */
export const meiliSearchService = new MeiliSearchService();
