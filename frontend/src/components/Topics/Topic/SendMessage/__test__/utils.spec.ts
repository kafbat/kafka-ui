import { serdesPayload } from 'lib/fixtures/topicMessages';
import {
  formatJsonString,
  getDefaultValues,
  getSerdeOptions,
  looksLikeJson,
  validateBySchema,
  validateJsonField,
} from 'components/Topics/Topic/SendMessage/utils';
import { SerdeDescription } from 'generated-sources';

describe('SendMessage utils', () => {
  describe('getDefaultValues', () => {
    it('should return default values', () => {
      const actual = getDefaultValues(serdesPayload);
      expect(actual.keySerde).toEqual(
        serdesPayload.key?.find((item) => item.preferred)?.name
      );
      expect(actual.key).not.toBeUndefined();
      expect(actual.valueSerde).toEqual(
        serdesPayload.value?.find((item) => item.preferred)?.name
      );
      expect(actual.content).not.toBeUndefined();
    });
    it('works even with empty serdes', () => {
      const actual = getDefaultValues({});
      expect(actual.keySerde).toBeUndefined();
      expect(actual.key).toBeUndefined();
      expect(actual.valueSerde).toBeUndefined();
      expect(actual.content).toBeUndefined();
    });
  });
  describe('getSerdeOptions', () => {
    it('should return options', () => {
      const options = getSerdeOptions(serdesPayload.key as SerdeDescription[]);
      expect(options).toHaveLength(2);
    });
    it('should skip options without label', () => {
      const keySerdes = serdesPayload.key as SerdeDescription[];
      const payload = [{ ...keySerdes[0], name: undefined }, keySerdes[1]];
      const options = getSerdeOptions(payload);
      expect(options).toHaveLength(1);
    });
  });
  describe('validateBySchema', () => {
    const defaultSchema = '{"type": "integer", "minimum" : 1, "maximum" : 2 }';

    it('should return empty error data if value is empty', () => {
      expect(validateBySchema('', defaultSchema, 'key')).toHaveLength(0);
    });

    it('should return empty error data if schema is empty', () => {
      expect(validateBySchema('My Value', '', 'key')).toHaveLength(0);
    });

    it('should return parsing error data if schema is not parsed with type of key', () => {
      const schema = '{invalid';
      expect(validateBySchema('My Value', schema, 'key')).toEqual([
        `Error in parsing the "key" field schema`,
      ]);
    });
    it('should return parsing error data if schema is not parsed with type of key', () => {
      const schema = '{invalid';
      expect(validateBySchema('My Value', schema, 'content')).toEqual([
        `Error in parsing the "content" field schema`,
      ]);
    });
    it('should return empty error data if schema type is string', () => {
      const schema = `{"type": "string"}`;
      expect(validateBySchema('My Value', schema, 'key')).toHaveLength(0);
    });
    it('returns errors on invalid input data', () => {
      expect(validateBySchema('0', defaultSchema, 'key')).toEqual([
        'Key/minimum - must be >= 1',
      ]);
    });
    it('returns error on broken key value', () => {
      expect(validateBySchema('{120', defaultSchema, 'key')).toEqual([
        'Error in parsing the "key" field value',
      ]);
    });
    it('returns error on broken content value', () => {
      expect(validateBySchema('{120', defaultSchema, 'content')).toEqual([
        'Error in parsing the "content" field value',
      ]);
    });

    it('should successfully validate when schema references json-schema version draft-07', () => {
      const schema = `{"type":"object","title":"A","description":"A","$id":"https://example.com/A.json",
      "$schema":"http://json-schema.org/draft-07/schema#","required":["a"],"properties":{"a":{"type":"number"}}}`;
      expect(validateBySchema('{"a": 6}', schema, 'key')).toHaveLength(0);
    });
    it('should successfully validate when schema references json-schema version draft-06', () => {
      const schema = `{"type":"object","title":"A","description":"A","$id":"https://example.com/A.json",
      "$schema":"http://json-schema.org/draft-06/schema#","required":["a"],"properties":{"a":{"type":"number"}}}`;
      expect(validateBySchema('{"a": 6}', schema, 'key')).toHaveLength(0);
    });
    it('should successfully validate when schema references json-schema version draft-04', () => {
      const schema = `{"type":"object","title":"A","description":"A","id":"https://example.com/A.json",
      "$schema":"http://json-schema.org/draft-04/schema#","required":["a"],"properties":{"a":{"type":"number"}}}`;
      expect(validateBySchema('{"a": 6}', schema, 'key')).toHaveLength(0);
    });
    it('should successfully validate when schema references json-schema version draft-2019-09', () => {
      const schema = `{"type":"object","title":"A","description":"A","$id":"https://example.com/A.json",
      "$schema":"https://json-schema.org/draft/2019-09/schema","required":["a"],"properties":{"a":{"type":"number"}}}`;
      expect(validateBySchema('{"a": 6}', schema, 'key')).toHaveLength(0);
    });
    it('should successfully validate when schema references json-schema version draft-2020-12', () => {
      const schema = `{"type":"object","title":"A","description":"A","$id":"https://example.com/A.json",
      "$schema":"https://json-schema.org/draft/2020-12/schema","required":["a"],"properties":{"a":{"type":"number"}}}`;
      expect(validateBySchema('{"a": 6}', schema, 'key')).toHaveLength(0);
    });
  });

  describe('formatJsonString', () => {
    it('formats minified JSON object with 2-space indentation', () => {
      expect(formatJsonString('{"a":1,"b":{"c":"hello"}}')).toEqual({
        formatted: '{\n  "a": 1,\n  "b": {\n    "c": "hello"\n  }\n}',
        error: null,
      });
    });

    it('formats JSON array with 2-space indentation', () => {
      expect(formatJsonString('[1,{"x":true}]')).toEqual({
        formatted: '[\n  1,\n  {\n    "x": true\n  }\n]',
        error: null,
      });
    });

    it('is idempotent on already-formatted JSON', () => {
      const formatted = '{\n  "a": 1\n}';
      expect(formatJsonString(formatted)).toEqual({
        formatted,
        error: null,
      });
    });

    it('preserves unicode and special characters', () => {
      expect(formatJsonString('{"text":"caf\\u00e9","line":"a\\nb"}')).toEqual({
        formatted: '{\n  "text": "café",\n  "line": "a\\nb"\n}',
        error: null,
      });
    });

    it('preserves 64-bit integers and trailing-zero decimals without precision loss', () => {
      expect(formatJsonString('{"id":9007199254740993,"amount":1.00}')).toEqual(
        {
          formatted: '{\n  "id": 9007199254740993,\n  "amount": 1.00\n}',
          error: null,
        }
      );
    });

    it('returns empty and whitespace input unchanged without error', () => {
      expect(formatJsonString('')).toEqual({ formatted: '', error: null });
      expect(formatJsonString('   ')).toEqual({
        formatted: '   ',
        error: null,
      });
    });

    it('preserves original input and returns error message for invalid JSON', () => {
      const invalid = '{invalid';
      const result = formatJsonString(invalid);
      expect(result.formatted).toBe(invalid);
      expect(result.error).toBeTruthy();
    });
  });

  describe('validateJsonField', () => {
    it('returns null for empty, undefined, or whitespace values', () => {
      expect(validateJsonField(undefined, 'Key')).toBeNull();
      expect(validateJsonField('', 'Key')).toBeNull();
      expect(validateJsonField('   ', 'Value')).toBeNull();
    });

    it('returns null for valid JSON', () => {
      expect(validateJsonField('{"a": 1}', 'Value')).toBeNull();
    });

    it('returns descriptive error message for invalid JSON', () => {
      const error = validateJsonField('{bad', 'Value');
      expect(error).toMatch(/^Invalid JSON in Value field: .+/);
    });
  });

  describe('looksLikeJson', () => {
    it('detects JSON object and array strings', () => {
      expect(looksLikeJson('{"a": 1}')).toBe(true);
      expect(looksLikeJson('  [1, 2]')).toBe(true);
    });

    it('returns false for empty or non-object/array values', () => {
      expect(looksLikeJson(undefined)).toBe(false);
      expect(looksLikeJson('')).toBe(false);
      expect(looksLikeJson('plain text')).toBe(false);
      expect(looksLikeJson('123')).toBe(false);
    });
  });
});
