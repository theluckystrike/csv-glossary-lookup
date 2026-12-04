import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian-test-mocks/obsidian';
import { buildGlossary, canInsert, lookup, parseDelimited } from '../src/glossary';
import { DEFAULT_SETTINGS, normalizeSettings } from '../src/settings';
import CsvGlossaryLookupPlugin from '../src/main';
import { resetPro } from '../src/pro';
import manifest from '../manifest.json';

afterEach(() => resetPro());

describe('defensive edge cases', () => {
	it('handles empty, null, UTF-8 BOM, CRLF, and lone CR inputs in parseDelimited', async () => {
		expect(await parseDelimited('', ',')).toEqual([]);
		expect(await parseDelimited(null as unknown as string, ',')).toEqual([]);
		expect(await parseDelimited('\uFEFFterm,meaning\r\nbank,river\rnote,record', ',')).toEqual([
			['term', 'meaning'],
			['bank', 'river'],
			['note', 'record'],
		]);
	});

	it('rejects null rows or null/NaN mapping in buildGlossary', async () => {
		await expect(buildGlossary(null as unknown as string[][], { term: 0, meaning: 1 })).rejects.toThrow('two columns');
		await expect(buildGlossary([['term', 'meaning'], ['a', 'b']], null as unknown as { term: number; meaning: number })).rejects.toThrow('two different columns');
		await expect(buildGlossary([['term', 'meaning'], ['a', 'b']], { term: Number.NaN, meaning: 1 })).rejects.toThrow('two different columns');
	});

	it('guards lookup and canInsert against null, empty, and whitespace-only inputs', async () => {
		const g = await buildGlossary([['term', 'meaning'], ['bank', 'river']], { term: 0, meaning: 1 });
		expect(lookup(g, '', true)).toEqual([]);
		expect(lookup(g, '   ', true)).toEqual([]);
		expect(lookup(g, null as unknown as string, true)).toEqual([]);
		expect(lookup(null as unknown as typeof g, 'bank', true)).toEqual([]);
		expect(canInsert('a', 'a', '', '', true)).toBe(false);
		expect(canInsert(null as unknown as string, 'a', 'a', 'a', true)).toBe(false);
	});

	it('drops profiles with empty ids, negative or equal mapping indices, or non-object saved data', () => {
		expect(normalizeSettings('corrupted' as unknown as null)).toEqual(DEFAULT_SETTINGS);
		const normalized = normalizeSettings({
			profiles: [
				{ id: '', name: 'Empty ID', fileName: 'a.csv', text: 'a,b\n1,2', delimiter: ',', mapping: { term: 0, meaning: 1 }, hasHeader: true },
				{ id: 'neg', name: 'Negative', fileName: 'a.csv', text: 'a,b\n1,2', delimiter: ',', mapping: { term: -1, meaning: 1 }, hasHeader: true },
				{ id: 'same', name: 'Equal', fileName: 'a.csv', text: 'a,b\n1,2', delimiter: ',', mapping: { term: 0, meaning: 0 }, hasHeader: true },
				{ id: 'nan', name: 'NaN', fileName: 'a.csv', text: 'a,b\n1,2', delimiter: ',', mapping: { term: Number.NaN, meaning: 1 }, hasHeader: true },
				{ id: 'ok', name: 'Valid', fileName: 'a.csv', text: 'a,b\n1,2', delimiter: ',', mapping: { term: 0, meaning: 1 }, hasHeader: true },
			],
		});
		expect(normalized.profiles.map((p) => p.id)).toEqual(['ok']);
		expect(normalized.activeId).toBe('ok');
	});

	it('guards onunload against late onLayoutReady callbacks and clears plugin state', async () => {
		const app = App.createConfigured__();
		let readyCb: (() => void) | null = null;
		app.workspace.onLayoutReady = vi.fn((cb: () => void) => { readyCb = cb; });
		const plugin = new CsvGlossaryLookupPlugin(app as never, manifest as never);
		await plugin.onload();
		const proRef = plugin.pro!;
		const refreshSpy = vi.spyOn(proRef, 'refresh');
		const loadIndexesSpy = vi.spyOn(plugin, 'loadIndexes');
		plugin.onunload();
		expect(plugin.pro).toBeNull();
		expect(plugin.settingTab).toBeNull();
		expect(plugin.lookupTerm('   ')).toEqual([]);
		readyCb?.();
		expect(refreshSpy).not.toHaveBeenCalled();
		expect(loadIndexesSpy).not.toHaveBeenCalled();
	});
});
