package io.kafbat.ui.serdes.builtin.sr;

import static io.kafbat.ui.serdes.builtin.sr.SchemaRegistrySerde.SUBJECT_PARAMETER_NAME;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.json.JsonMapper;
import io.confluent.kafka.schemaregistry.ParsedSchema;
import io.confluent.kafka.schemaregistry.avro.AvroSchema;
import io.confluent.kafka.schemaregistry.client.MockSchemaRegistryClient;
import io.confluent.kafka.schemaregistry.client.rest.entities.SchemaReference;
import io.confluent.kafka.schemaregistry.client.rest.exceptions.RestClientException;
import io.confluent.kafka.schemaregistry.json.JsonSchema;
import io.confluent.kafka.schemaregistry.protobuf.ProtobufSchema;
import io.kafbat.ui.serde.api.DeserializeResult;
import io.kafbat.ui.serde.api.SchemaDescription;
import io.kafbat.ui.serde.api.Serde;
import io.kafbat.ui.util.jsonschema.JsonAvroConversion;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import lombok.SneakyThrows;
import net.bytebuddy.utility.RandomString;
import org.apache.avro.generic.GenericDatumWriter;
import org.apache.avro.io.Encoder;
import org.apache.avro.io.EncoderFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class SchemaRegistrySerdeTest {

  private final MockSchemaRegistryClient registryClient = new MockSchemaRegistryClient();

  private SchemaRegistrySerde serde;

  @BeforeEach
  void init() {
    serde = new SchemaRegistrySerde();
    serde.configure(List.of("wontbeused"), registryClient, "%s-key", "%s-value", true);
  }

  @ParameterizedTest
  @CsvSource({
      "test_topic, test_topic-key, KEY",
      "test_topic, test_topic-value, VALUE"
  })
  @SneakyThrows
  void returnsSchemaDescriptionIfSchemaRegisteredInSR(String topic, String subject, Serde.Target target) {
    int schemaId = registryClient.register(subject, new AvroSchema("{ \"type\": \"int\" }"));
    int registeredVersion = registryClient.getLatestSchemaMetadata(subject).getVersion();

    var schemaOptional = serde.getSchema(topic, target);
    assertThat(schemaOptional).isPresent();

    SchemaDescription schemaDescription = schemaOptional.get();
    assertThat(schemaDescription.getSchema())
        .contains(
            "{\"$id\":\"int\",\"$schema\":\"https://json-schema.org/draft/2020-12/schema\",\"type\":\"integer\"}");
    assertThat(schemaDescription.getAdditionalProperties())
        .containsOnlyKeys("subject", "schemaId", "latestVersion", "type")
        .containsEntry("subject", subject)
        .containsEntry("schemaId", schemaId)
        .containsEntry("latestVersion", registeredVersion)
        .containsEntry("type", "AVRO");
  }

  @Test
  void returnsEmptyDescriptorIfSchemaNotRegisteredInSR() {
    String topic = "test";
    assertThat(serde.getSchema(topic, Serde.Target.KEY)).isEmpty();
    assertThat(serde.getSchema(topic, Serde.Target.VALUE)).isEmpty();
  }

  @Test
  void serializeTreatsInputAsJsonAvroSchemaPayload() throws RestClientException, IOException {
    AvroSchema schema = new AvroSchema(
        "{"
            + "  \"type\": \"record\","
            + "  \"name\": \"TestAvroRecord1\","
            + "  \"fields\": ["
            + "    {"
            + "      \"name\": \"field1\","
            + "      \"type\": \"string\""
            + "    },"
            + "    {"
            + "      \"name\": \"field2\","
            + "      \"type\": \"int\""
            + "    }"
            + "  ]"
            + "}"
    );
    String jsonValue = "{ \"field1\":\"testStr\", \"field2\": 123 }";
    String topic = "test";

    int schemaId = registryClient.register(topic + "-value", schema);
    byte[] serialized = serde.serializer(topic, Serde.Target.VALUE).serialize(jsonValue);
    byte[] expected = toBytesWithMagicByteAndSchemaId(schemaId, jsonValue, schema);
    assertThat(serialized).isEqualTo(expected);
  }

  @Test
  void deserializeReturnsJsonAvroMsgJsonRepresentation() throws RestClientException, IOException {
    AvroSchema schema = new AvroSchema(
        "{"
            + "  \"type\": \"record\","
            + "  \"name\": \"TestAvroRecord1\","
            + "  \"fields\": ["
            + "    {"
            + "      \"name\": \"field1\","
            + "      \"type\": \"string\""
            + "    },"
            + "    {"
            + "      \"name\": \"field2\","
            + "      \"type\": \"int\""
            + "    }"
            + "  ]"
            + "}"
    );
    String jsonValue = "{ \"field1\":\"testStr\", \"field2\": 123 }";

    String topic = "test";
    int schemaId = registryClient.register(topic + "-value", schema);

    byte[] data = toBytesWithMagicByteAndSchemaId(schemaId, jsonValue, schema);
    var result = serde.deserializer(topic, Serde.Target.VALUE).deserialize(null, data);

    assertJsonsEqual(jsonValue, result.getResult());
    assertThat(result.getType()).isEqualTo(DeserializeResult.Type.JSON);
    assertThat(result.getAdditionalProperties())
        .contains(Map.entry("type", "AVRO"))
        .contains(Map.entry("id", schemaId))
        .contains(Map.entry("subjects", List.of(topic + "-value")));
  }

  @Nested
  class SerdeWithDisabledSubjectExistenceCheck {

    @BeforeEach
    void init() {
      serde.configure(List.of("wontbeused"), registryClient, "%s-key", "%s-value", false);
    }

    @Test
    void canDeserializeAlwaysReturnsTrue() {
      String topic = RandomString.make(10);
      assertThat(serde.canDeserialize(topic, Serde.Target.KEY)).isTrue();
      assertThat(serde.canDeserialize(topic, Serde.Target.VALUE)).isTrue();
    }
  }

  @Nested
  class SerdeWithEnabledSubjectExistenceCheck {

    @BeforeEach
    void init() {
      serde.configure(List.of("wontbeused"), registryClient, "%s-key", "%s-value", true);
    }

    @Test
    void canDeserializeReturnsTrueIfSubjectExists() throws Exception {
      String topic = RandomString.make(10);
      registryClient.register(topic + "-key", new AvroSchema("\"int\""));
      registryClient.register(topic + "-value", new AvroSchema("\"int\""));

      assertThat(serde.canDeserialize(topic, Serde.Target.KEY)).isTrue();
      assertThat(serde.canDeserialize(topic, Serde.Target.VALUE)).isTrue();
    }

    @Test
    void canDeserializeReturnsFalseIfSubjectDoesNotExist() {
      String topic = RandomString.make(10);
      assertThat(serde.canDeserialize(topic, Serde.Target.KEY)).isFalse();
      assertThat(serde.canDeserialize(topic, Serde.Target.VALUE)).isFalse();
    }
  }

  @Test
  void canDeserializeAndCanSerializeReturnsTrueIfSubjectExists() throws Exception {
    String topic = RandomString.make(10);
    registryClient.register(topic + "-key", new AvroSchema("\"int\""));
    registryClient.register(topic + "-value", new AvroSchema("\"int\""));

    assertThat(serde.canSerialize(topic, Serde.Target.KEY)).isTrue();
    assertThat(serde.canSerialize(topic, Serde.Target.VALUE)).isTrue();
  }

  @Test
  void canSerializeReturnsFalseIfSubjectDoesNotExist() {
    String topic = RandomString.make(10);
    assertThat(serde.canSerialize(topic, Serde.Target.KEY)).isFalse();
    assertThat(serde.canSerialize(topic, Serde.Target.VALUE)).isFalse();
  }

  @SneakyThrows
  private void assertJsonsEqual(String expected, String actual) {
    var mapper = new JsonMapper();
    assertThat(mapper.readTree(actual)).isEqualTo(mapper.readTree(expected));
  }

  private byte[] toBytesWithMagicByteAndSchemaId(int schemaId, String json, AvroSchema schema) {
    return toBytesWithMagicByteAndSchemaId(schemaId, jsonToAvro(json, schema));
  }

  private byte[] toBytesWithMagicByteAndSchemaId(int schemaId, byte[] body) {
    return ByteBuffer.allocate(1 + 4 + body.length)
        .put((byte) 0)
        .putInt(schemaId)
        .put(body)
        .array();
  }

  @SneakyThrows
  private byte[] jsonToAvro(String json, AvroSchema schema) {
    GenericDatumWriter<Object> writer = new GenericDatumWriter<>(schema.rawSchema());
    ByteArrayOutputStream output = new ByteArrayOutputStream();
    Encoder encoder = EncoderFactory.get().binaryEncoder(output, null);
    writer.write(JsonAvroConversion.convertJsonToAvro(json, schema.rawSchema()), encoder);
    encoder.flush();
    return output.toByteArray();
  }

  @Test
  void avroFieldsRepresentationIsConsistentForSerializationAndDeserialization() throws Exception {
    AvroSchema schema = new AvroSchema(
        """
             {
               "type": "record",
               "name": "TestAvroRecord",
               "fields": [
                 {
                   "name": "f_int",
                   "type": "int"
                 },
                 {
                   "name": "f_long",
                   "type": "long"
                 },
                 {
                   "name": "f_string",
                   "type": "string"
                 },
                 {
                   "name": "f_boolean",
                   "type": "boolean"
                 },
                 {
                   "name": "f_float",
                   "type": "float"
                 },
                 {
                   "name": "f_double",
                   "type": "double"
                 },
                 {
                   "name": "f_enum",
                   "type" : {
                    "type": "enum",
                    "name": "Suit",
                    "symbols" : ["SPADES", "HEARTS", "DIAMONDS", "CLUBS"]
                   }
                 },
                 {
                  "name": "f_map",
                  "type": {
                     "type": "map",
                     "values" : "string",
                     "default": {}
                   }
                 },
                 {
                  "name": "f_union",
                  "type": ["null", "string", "int" ]
                 },
                 {
                  "name": "f_optional_to_test_not_filled_case",
                  "type": [ "null", "string"]
                 },
                 {
                     "name" : "f_fixed",
                     "type" : { "type" : "fixed" ,"size" : 8, "name": "long_encoded" }
                   },
                   {
                     "name" : "f_bytes",
                     "type": "bytes"
                   }
               ]
            }"""
    );

    // Note: f_optional_to_test_not_filled_case is omitted since default showNullValues=false
    String jsonPayload = """
        {
          "f_int": 123,
          "f_long": 4294967294,
          "f_string": "string here",
          "f_boolean": true,
          "f_float": 123.1,
          "f_double": 123456.123456,
          "f_enum": "SPADES",
          "f_map": { "k1": "string value" },
          "f_union": { "int": 123 },
          "f_fixed": "\\u0000\\u0000\\u0000\\u0000\\u0000\\u0000\\u0004Ò",
          "f_bytes": "\\u0000\\u0000\\u0000\\u0000\\u0000\\u0000\\t)"
        }
        """;

    registryClient.register("test-value", schema);
    assertSerdeCycle("test", jsonPayload);
  }

  @Test
  void avroLogicalTypesRepresentationIsConsistentForSerializationAndDeserialization() throws Exception {
    AvroSchema schema = new AvroSchema(
        """
             {
               "type": "record",
               "name": "TestAvroRecord",
               "fields": [
                 {
                   "name": "lt_date",
                   "type": { "type": "int", "logicalType": "date" }
                 },
                 {
                   "name": "lt_uuid",
                   "type": { "type": "string", "logicalType": "uuid" }
                 },
                 {
                   "name": "lt_decimal",
                   "type": { "type": "bytes", "logicalType": "decimal", "precision": 22, "scale":10 }
                 },
                 {
                   "name": "lt_time_millis",
                   "type": { "type": "int", "logicalType": "time-millis"}
                 },
                 {
                   "name": "lt_time_micros",
                   "type": { "type": "long", "logicalType": "time-micros"}
                 },
                 {
                   "name": "lt_timestamp_millis",
                   "type": { "type": "long", "logicalType": "timestamp-millis" }
                 },
                 {
                   "name": "lt_timestamp_micros",
                   "type": { "type": "long", "logicalType": "timestamp-micros" }
                 },
                 {
                   "name": "lt_timestamp_nanos",
                   "type": { "type": "long", "logicalType": "timestamp-nanos" }
                 },
                 {
                   "name": "lt_local_timestamp_millis",
                   "type": { "type": "long", "logicalType": "local-timestamp-millis" }
                 },
                 {
                   "name": "lt_local_timestamp_micros",
                   "type": { "type": "long", "logicalType": "local-timestamp-micros" }
                 },
                 {
                   "name": "lt_local_timestamp_nanos",
                   "type": { "type": "long", "logicalType": "local-timestamp-nanos" }
                 }
               ]
            }"""
    );

    String jsonPayload = """
        {
          "lt_date":"1991-08-14",
          "lt_decimal": 2.1617413862327545E11,
          "lt_time_millis": "10:15:30.001",
          "lt_time_micros": "10:15:30.123456",
          "lt_uuid": "a37b75ca-097c-5d46-6119-f0637922e908",
          "lt_timestamp_millis": "2007-12-03T10:15:30.123Z",
          "lt_timestamp_micros": "2007-12-03T10:15:30.123456Z",
          "lt_timestamp_nanos": "2007-12-03T10:15:30.123456789Z",
          "lt_local_timestamp_millis": "2017-12-03T10:15:30.123",
          "lt_local_timestamp_micros": "2017-12-03T10:15:30.123456",
          "lt_local_timestamp_nanos": "2017-12-03T10:15:30.123456789"
        }
        """;

    registryClient.register("test-value", schema);
    assertSerdeCycle("test", jsonPayload);
  }

  // 1. serialize input json to binary
  // 2. deserialize from binary
  // 3. check that deserialized version equal to input
  void assertSerdeCycle(String topic, String jsonInput) {
    byte[] serializedBytes = serde.serializer(topic, Serde.Target.VALUE).serialize(jsonInput);
    var deserializedJson = serde.deserializer(topic, Serde.Target.VALUE)
        .deserialize(null, serializedBytes)
        .getResult();
    assertJsonsEqual(jsonInput, deserializedJson);
  }

  @Nested
  class ConfigurableAvroDisplayOptions {

    @Test
    void showNullValuesWhenEnabled() throws Exception {
      serde.configure(
          List.of("wontbeused"),
          registryClient,
          "%s-key",
          "%s-value",
          true,
          new FormatterProperties(true, false),
          1024,
          0
      );

      AvroSchema schema = new AvroSchema(
          """
               {
                 "type": "record",
                 "name": "TestRecord",
                 "fields": [
                   {"name": "id", "type": "string"},
                   {"name": "nullable_field", "type": ["null", "string"], "default": null}
                 ]
              }"""
      );

      String topic = "test-nulls";
      int schemaId = registryClient.register(topic + "-value", schema);

      // Serialize with null value
      String jsonInput = """
          {
            "id": "test-id"
          }
          """;

      byte[] data = toBytesWithMagicByteAndSchemaId(schemaId, jsonInput, schema);
      var result = serde.deserializer(topic, Serde.Target.VALUE).deserialize(null, data);

      // With showNullValues=true, the null field should be present in output
      assertJsonsEqual("""
          {
            "id": "test-id",
            "nullable_field": null
          }
          """, result.getResult());
    }

    @Test
    void useFullyQualifiedNamesWhenEnabled() throws Exception {
      serde.configure(
          List.of("wontbeused"), registryClient,
          "%s-key",
          "%s-value",
          true,
          new FormatterProperties(false, true),
          1024,
          0
      );

      AvroSchema schema = new AvroSchema(
          """
               {
                 "type": "record",
                 "namespace": "io.kafbat.test",
                 "name": "TestRecord",
                 "fields": [
                   {"name": "id", "type": "string"},
                   {"name": "optional_string", "type": ["null", "string"], "default": null}
                 ]
              }"""
      );

      String topic = "test-fqn";
      int schemaId = registryClient.register(topic + "-value", schema);

      String jsonInput = """
          {
            "id": "test-id",
            "optional_string": { "string": "hello" }
          }
          """;

      byte[] data = toBytesWithMagicByteAndSchemaId(schemaId, jsonInput, schema);
      var result = serde.deserializer(topic, Serde.Target.VALUE).deserialize(null, data);

      // With useFullyQualifiedNames=true, union types should use full names
      assertJsonsEqual("""
          {
            "id": "test-id",
            "optional_string": { "string": "hello" }
          }
          """, result.getResult());
    }

    @Test
    void useShortNamesWhenFlagDisabled() throws Exception {
      // Default: useFullyQualifiedNames=false (empty map = defaults)
      serde.configure(
          List.of("wontbeused"),
          registryClient,
          "%s-key",
          "%s-value",
          true
      );

      AvroSchema schema = new AvroSchema(
          """
               {
                 "type": "record",
                 "namespace": "io.kafbat.test",
                 "name": "TestRecord",
                 "fields": [
                   {"name": "id", "type": "string"},
                   {"name": "nested", "type": ["null", {
                     "type": "record",
                     "name": "NestedRecord",
                     "fields": [{"name": "value", "type": "int"}]
                   }], "default": null}
                 ]
              }"""
      );

      String topic = "test-short-names";
      int schemaId = registryClient.register(topic + "-value", schema);

      String jsonInput = """
          {
            "id": "test-id",
            "nested": { "NestedRecord": { "value": 42 } }
          }
          """;

      byte[] data = toBytesWithMagicByteAndSchemaId(schemaId, jsonInput, schema);
      var result = serde.deserializer(topic, Serde.Target.VALUE).deserialize(null, data);

      // With useFullyQualifiedNames=false, should use short names
      assertJsonsEqual("""
          {
            "id": "test-id",
            "nested": { "NestedRecord": { "value": 42 } }
          }
          """, result.getResult());
    }

    @Test
    void bothFlagsEnabledTogether() throws Exception {
      serde.configure(
          List.of("wontbeused"),
          registryClient,
          "%s-key",
          "%s-value",
          true,
          new FormatterProperties(true, true),
          1024,
          0
      );

      AvroSchema schema = new AvroSchema(
          """
               {
                 "type": "record",
                 "namespace": "io.kafbat.test",
                 "name": "TestRecord",
                 "fields": [
                   {"name": "id", "type": "string"},
                   {"name": "nullable_field", "type": ["null", "string"], "default": null},
                   {"name": "nested", "type": ["null", {
                     "type": "record",
                     "name": "NestedRecord",
                     "fields": [{"name": "value", "type": "int"}]
                   }], "default": null}
                 ]
              }"""
      );

      String topic = "test-both-flags";
      int schemaId = registryClient.register(topic + "-value", schema);

      String jsonInput = """
          {
            "id": "test-id",
            "nested": { "io.kafbat.test.NestedRecord": { "value": 42 } }
          }
          """;

      byte[] data = toBytesWithMagicByteAndSchemaId(schemaId, jsonInput, schema);
      var result = serde.deserializer(topic, Serde.Target.VALUE).deserialize(null, data);

      // With both flags: show nulls and use fully qualified names
      assertJsonsEqual("""
          {
            "id": "test-id",
            "nullable_field": null,
            "nested": { "io.kafbat.test.NestedRecord": { "value": 42 } }
          }
          """, result.getResult());
    }
  }

  @Nested
  class GetSchemaSubjectsTests {

    List<String> resolveSubjects(String topic, Serde.Target target) {
      var parameters = serde.getParameters(topic, target);
      return parameters.stream()
          .filter(p -> p.getName().equals(SUBJECT_PARAMETER_NAME))
          .findFirst().orElseThrow().getAllowedValues();
    }

    @Test
    @SneakyThrows
    void returnsSubjectForTopicNameStrategy() {
      String topic = "test-topic";
      registryClient.register(topic + "-key", new AvroSchema("\"int\""));
      registryClient.register(topic + "-value", new AvroSchema("\"string\""));

      var keySubjects = resolveSubjects(topic, Serde.Target.KEY);
      var valueSubjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(keySubjects).containsExactly(topic + "-key");
      assertThat(valueSubjects).containsExactly(topic + "-value");
    }

    @Test
    @SneakyThrows
    void returnsSubjectsForTopicRecordNameStrategy() {
      String topic = "orders";
      // TopicRecordNameStrategy: topic-RecordName
      registryClient.register("orders-OrderCreated", new AvroSchema("\"int\""));
      registryClient.register("orders-OrderUpdated", new AvroSchema("\"string\""));

      var parameters = serde.getParameters(topic, Serde.Target.VALUE);
      assertThat(parameters).hasSize(1);
      assertThat(parameters.getFirst().getAllowedValues()).contains("orders-OrderCreated", "orders-OrderUpdated");
    }

    @Test
    @SneakyThrows
    void returnsSubjectsForRecordNameStrategy() {
      String topic = "any-topic";
      // RecordNameStrategy: fully qualified name (no -key or -value suffix)
      registryClient.register("com.example.User", new AvroSchema("\"int\""));
      registryClient.register("com.example.Order", new AvroSchema("\"string\""));

      var subjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(subjects).contains("com.example.User", "com.example.Order");
    }

    @Test
    @SneakyThrows
    void excludesOppositeTypeSubjects() {
      String topic = "test-topic";
      registryClient.register(topic + "-key", new AvroSchema("\"int\""));
      registryClient.register(topic + "-value", new AvroSchema("\"string\""));

      var keySubjects = resolveSubjects(topic, Serde.Target.KEY);
      var valueSubjects = resolveSubjects(topic, Serde.Target.VALUE);

      // KEY should not include -value subjects
      assertThat(keySubjects).doesNotContain(topic + "-value");
      // VALUE should not include -key subjects
      assertThat(valueSubjects).doesNotContain(topic + "-key");
    }

    @Test
    @SneakyThrows
    void includesMultipleApplicableSubjects() {
      String topic = "events";
      // Register subjects for all three strategies
      registryClient.register("events-key", new AvroSchema("\"int\""));
      registryClient.register("events-value", new AvroSchema("\"string\""));
      registryClient.register("events-UserCreated", new AvroSchema("\"int\""));
      registryClient.register("com.example.Event", new AvroSchema("\"string\""));

      var valueSubjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(valueSubjects).contains(
          "events-value",       // TopicNameStrategy
          "events-UserCreated", // TopicRecordNameStrategy
          "com.example.Event"   // RecordNameStrategy
      );
    }

    @Test
    void returnsEmptyListWhenNoSubjectsExist() {
      String topic = "nonexistent-topic";

      var subjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(subjects).isEmpty();
    }

    @Test
    @SneakyThrows
    void returnsSubjectsForAvroSchema() {
      String topic = "avro-topic";
      registryClient.register(topic + "-value", new AvroSchema("\"int\""));

      var subjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(subjects).contains(topic + "-value");
    }

    @Test
    @SneakyThrows
    void returnsSubjectsForProtobufSchema() {
      String topic = "proto-topic";
      ProtobufSchema protoSchema = new ProtobufSchema(
          """
              syntax = "proto3";
              message TestMessage {
                string field1 = 1;
              }
              """
      );
      registryClient.register(topic + "-value", protoSchema);

      var subjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(subjects).contains(topic + "-value");
    }

    @Test
    @SneakyThrows
    void returnsSubjectsForJsonSchema() {
      String topic = "json-topic";
      JsonSchema jsonSchema = new JsonSchema(
          """
              {
                "$schema": "http://json-schema.org/draft-07/schema#",
                "type": "object",
                "properties": {
                  "field1": { "type": "string" }
                }
              }
              """
      );
      registryClient.register(topic + "-value", jsonSchema);

      var subjects = resolveSubjects(topic, Serde.Target.VALUE);

      assertThat(subjects).contains(topic + "-value");
    }
  }

  @Nested
  class SerializerWithSubjectTests {

    private static final AvroSchema AVRO_RECORD_SCHEMA = new AvroSchema(
        """
            {
              "type": "record",
              "name": "TestRecord",
              "fields": [
                {"name": "field1", "type": "string"}
              ]
            }
            """
    );

    private static final ProtobufSchema PROTOBUF_SCHEMA = new ProtobufSchema(
        """
            syntax = "proto3";
            message TestRecord {
              string field1 = 1;
            }
            """
    );

    private static final JsonSchema JSON_SCHEMA = new JsonSchema(
        """
            {
              "$schema": "http://json-schema.org/draft-07/schema#",
              "type": "object",
              "properties": {
                "field1": { "type": "string" }
              }
            }
            """
    );

    @Test
    @SneakyThrows
    void serializerWithSubjectUsesExplicitAvroSubject() {
      String topic = "test-topic";
      String explicitSubject = "com.example.CustomRecord";
      registryClient.register(explicitSubject, AVRO_RECORD_SCHEMA);

      var serializer = serde.serializer(topic, Serde.Target.VALUE, java.util.Map.of("subject", explicitSubject));
      String jsonInput = "{\"field1\": \"test value\"}";
      byte[] result = serializer.serialize(jsonInput);

      // Verify the result has the magic byte and schema id
      assertThat(result).isNotEmpty();
      assertThat(result[0]).isEqualTo((byte) 0); // magic byte
    }

    @Test
    @SneakyThrows
    void serializerWithSubjectUsesExplicitProtobufSubject() {
      String topic = "test-topic";
      String explicitSubject = "events-UserCreated";
      registryClient.register(explicitSubject, PROTOBUF_SCHEMA);

      var serializer = serde.serializer(topic, Serde.Target.VALUE, java.util.Map.of("subject", explicitSubject));
      String jsonInput = "{\"field1\": \"test value\"}";
      byte[] result = serializer.serialize(jsonInput);

      // Verify the result has the magic byte and schema id
      assertThat(result).isNotEmpty();
      assertThat(result[0]).isEqualTo((byte) 0); // magic byte
    }

    @Test
    @SneakyThrows
    void serializerWithSubjectUsesExplicitJsonSchemaSubject() {
      String topic = "test-topic";
      String explicitSubject = "io.kafbat.TestJson";
      registryClient.register(explicitSubject, JSON_SCHEMA);

      var serializer = serde.serializer(topic, Serde.Target.VALUE, java.util.Map.of("subject", explicitSubject));
      String jsonInput = "{\"field1\": \"test value\"}";
      byte[] result = serializer.serialize(jsonInput);

      // Verify the result has the magic byte and schema id
      assertThat(result).isNotEmpty();
      assertThat(result[0]).isEqualTo((byte) 0); // magic byte
    }

    @Test
    void serializerWithSubjectThrowsWhenSubjectNotFound() {
      String topic = "test-topic";
      String nonexistentSubject = "nonexistent.Subject";

      assertThat(org.assertj.core.api.Assertions.catchThrowable(
          () -> serde.serializer(topic, Serde.Target.VALUE, java.util.Map.of("subject", nonexistentSubject))
      )).isInstanceOf(io.kafbat.ui.exception.ValidationException.class)
          .hasMessageContaining(nonexistentSubject);
    }
  }

  @Nested
  class DeserializerResolvesBySchemaId {

    private final List<String> requestedSubjects = new CopyOnWriteArrayList<>();

    private final MockSchemaRegistryClient trackingClient = new MockSchemaRegistryClient() {
      @Override
      public ParsedSchema getSchemaBySubjectAndId(String subject, int id) throws IOException, RestClientException {
        requestedSubjects.add(subject);
        return super.getSchemaBySubjectAndId(subject, id);
      }
    };

    private SchemaRegistrySerde trackingSerde;

    @BeforeEach
    void init() {
      trackingSerde = new SchemaRegistrySerde();
      trackingSerde.configure(List.of("wontbeused"), trackingClient, "%s-key", "%s-value", false);
    }

    @ParameterizedTest
    @CsvSource({
        "AVRO, KEY", "AVRO, VALUE",
        "JSON, KEY", "JSON, VALUE",
        "PROTOBUF, KEY", "PROTOBUF, VALUE"
    })
    @SneakyThrows
    void deserializesForKeyAndValueTargets(SchemaType schemaType, Serde.Target target) {
      String topic = "subject-lookup-" + RandomString.make(8);
      String subject = topic + (target == Serde.Target.KEY ? "-key" : "-value");
      trackingClient.register(subject, schemaOf(schemaType));

      String jsonInput = "{\"field1\": \"some text\"}";
      byte[] data = trackingSerde.serializer(topic, target).serialize(jsonInput);
      requestedSubjects.clear();

      var result = trackingSerde.deserializer(topic, target).deserialize(null, data);

      assertJsonsEqual(jsonInput, result.getResult());
      assertThat(result.getAdditionalProperties())
          .containsEntry("type", schemaType.name())
          .containsEntry("subjects", List.of(subject));
      assertThat(requestedSubjects)
          .isNotEmpty()
          .allMatch(requestedSubject -> requestedSubject == null || requestedSubject.isEmpty());
    }

    @ParameterizedTest
    @CsvSource({
        "AVRO, KEY, topic", "AVRO, KEY, record", "AVRO, KEY, topic-record",
        "AVRO, VALUE, topic", "AVRO, VALUE, record", "AVRO, VALUE, topic-record",
        "JSON, KEY, topic", "JSON, KEY, record", "JSON, KEY, topic-record",
        "JSON, VALUE, topic", "JSON, VALUE, record", "JSON, VALUE, topic-record",
        "PROTOBUF, KEY, topic", "PROTOBUF, KEY, record", "PROTOBUF, KEY, topic-record",
        "PROTOBUF, VALUE, topic", "PROTOBUF, VALUE, record", "PROTOBUF, VALUE, topic-record"
    })
    @SneakyThrows
    void deserializesBySchemaIdAcrossSubjectStrategies(
        SchemaType schemaType, Serde.Target target, String subjectStrategy
    ) {
      String topic = "subject-strategy-" + RandomString.make(8);
      String subject = switch (subjectStrategy) {
        case "topic" -> topic + (target == Serde.Target.KEY ? "-value" : "-key");
        case "record" -> "com.example." + schemaType + ".Record";
        case "topic-record" -> topic + "-com.example." + schemaType + ".Record";
        default -> throw new IllegalArgumentException(subjectStrategy);
      };
      trackingClient.register(subject, schemaOf(schemaType));

      String jsonInput = "{\"field1\": \"subject strategy\"}";
      byte[] data = trackingSerde.serializer(
          topic, target, Map.of(SUBJECT_PARAMETER_NAME, subject)).serialize(jsonInput);
      requestedSubjects.clear();

      var result = trackingSerde.deserializer(topic, target).deserialize(null, data);

      assertJsonsEqual(jsonInput, result.getResult());
      assertThat(result.getAdditionalProperties())
          .containsEntry("type", schemaType.name())
          .containsEntry("subjects", List.of(subject));
      assertThat(requestedSubjects)
          .isNotEmpty()
          .allMatch(requestedSubject -> requestedSubject == null || requestedSubject.isEmpty());
    }

    @ParameterizedTest
    @CsvSource({"AVRO", "JSON", "PROTOBUF"})
    @SneakyThrows
    void keyDeserializationIgnoresMismatchedKeySubjectTemplate(SchemaType schemaType) {
      String topic = "key-template-" + RandomString.make(8);
      String subject = topic + "-key";
      trackingSerde.configure(List.of("wontbeused"), trackingClient, "%s-value", "%s-value", false);
      trackingClient.register(subject, schemaOf(schemaType));

      String jsonInput = "{\"field1\": \"key template\"}";
      byte[] data = trackingSerde.serializer(
          topic, Serde.Target.KEY, Map.of(SUBJECT_PARAMETER_NAME, subject)).serialize(jsonInput);
      requestedSubjects.clear();

      var result = trackingSerde.deserializer(topic, Serde.Target.KEY).deserialize(null, data);

      assertJsonsEqual(jsonInput, result.getResult());
      assertThat(result.getAdditionalProperties())
          .containsEntry("subjects", List.of(subject));
      assertThat(requestedSubjects)
          .isNotEmpty()
          .allMatch(requestedSubject -> requestedSubject == null || requestedSubject.isEmpty());
    }

    @ParameterizedTest
    @CsvSource({"AVRO", "JSON", "PROTOBUF"})
    @SuppressWarnings("unchecked")
    @SneakyThrows
    void preservesSubjectsSharingOneSchemaId(SchemaType schemaType) {
      String topic = "shared-schema-id-" + RandomString.make(8);
      String keySubject = topic + "-key";
      String valueSubject = topic + "-value";
      ParsedSchema schema = schemaOf(schemaType);
      int keySchemaId = trackingClient.register(keySubject, schema);
      int valueSchemaId = trackingClient.register(valueSubject, schema);
      assertThat(valueSchemaId).isEqualTo(keySchemaId);

      String jsonInput = "{\"field1\": \"shared schema id\"}";
      byte[] data = trackingSerde.serializer(
          topic, Serde.Target.KEY, Map.of(SUBJECT_PARAMETER_NAME, keySubject)).serialize(jsonInput);
      requestedSubjects.clear();

      var result = trackingSerde.deserializer(topic, Serde.Target.KEY).deserialize(null, data);

      assertJsonsEqual(jsonInput, result.getResult());
      assertThat(result.getAdditionalProperties())
          .containsEntry("type", schemaType.name())
          .containsEntry("id", keySchemaId);
      assertThat((List<Object>) result.getAdditionalProperties().get("subjects"))
          .containsExactlyInAnyOrder(keySubject, valueSubject);
      assertThat(requestedSubjects)
          .isNotEmpty()
          .allMatch(requestedSubject -> requestedSubject == null || requestedSubject.isEmpty());
    }

    @Test
    @SneakyThrows
    void deserializesPrimitiveAvroKeyBySchemaId() {
      String topic = "primitive-avro-key-" + RandomString.make(8);
      String subject = topic + "-value";
      trackingClient.register(subject, new AvroSchema("\"string\""));
      String jsonInput = "\"primitive Kafka key\"";
      byte[] data = trackingSerde.serializer(
          topic, Serde.Target.KEY, Map.of(SUBJECT_PARAMETER_NAME, subject)).serialize(jsonInput);
      requestedSubjects.clear();

      var result = trackingSerde.deserializer(topic, Serde.Target.KEY).deserialize(null, data);

      assertJsonsEqual(jsonInput, result.getResult());
      assertThat(result.getAdditionalProperties())
          .containsEntry("type", "AVRO")
          .containsEntry("subjects", List.of(subject));
      assertThat(requestedSubjects)
          .isNotEmpty()
          .allMatch(requestedSubject -> requestedSubject == null || requestedSubject.isEmpty());
    }

    @ParameterizedTest
    @CsvSource({"AVRO", "JSON", "PROTOBUF"})
    @SneakyThrows
    void deserializesReferencedSchemasBySchemaId(SchemaType schemaType) {
      String topic = "schema-reference-" + RandomString.make(8);
      String subject = "com.example." + schemaType + ".Envelope";
      trackingClient.register(subject, referencedSchema(schemaType));
      String jsonInput = "{\"child\":{\"id\":\"referenced value\"}}";
      byte[] data = trackingSerde.serializer(
          topic, Serde.Target.KEY, Map.of(SUBJECT_PARAMETER_NAME, subject)).serialize(jsonInput);
      requestedSubjects.clear();

      var result = trackingSerde.deserializer(topic, Serde.Target.KEY).deserialize(null, data);

      assertJsonsEqual(jsonInput, result.getResult());
      assertThat(result.getAdditionalProperties())
          .containsEntry("type", schemaType.name())
          .containsEntry("subjects", List.of(subject));
      assertThat(requestedSubjects)
          .isNotEmpty()
          .allMatch(requestedSubject -> requestedSubject == null || requestedSubject.isEmpty());
    }

    private ParsedSchema schemaOf(SchemaType schemaType) {
      return switch (schemaType) {
        case AVRO -> new AvroSchema(
            "{\"type\":\"record\",\"name\":\"TestRecord\",\"fields\":[{\"name\":\"field1\",\"type\":\"string\"}]}");
        case JSON -> new JsonSchema(
            "{\"type\":\"object\",\"properties\":{\"field1\":{\"type\":\"string\"}}}");
        case PROTOBUF -> new ProtobufSchema(
            "syntax = \"proto3\"; message TestRecord { string field1 = 1; }");
      };
    }

    @SneakyThrows
    private ParsedSchema referencedSchema(SchemaType schemaType) {
      String referenceSubject = "com.example." + schemaType + ".Child";
      return switch (schemaType) {
        case AVRO -> {
          AvroSchema child = new AvroSchema(
              "{\"type\":\"record\",\"name\":\"Child\",\"namespace\":\"com.example\","
                  + "\"fields\":[{\"name\":\"id\",\"type\":\"string\"}]}");
          trackingClient.register(referenceSubject, child);
          int version = trackingClient.getLatestSchemaMetadata(referenceSubject).getVersion();
          yield new AvroSchema(
              "{\"type\":\"record\",\"name\":\"Envelope\",\"namespace\":\"com.example\","
                  + "\"fields\":[{\"name\":\"child\",\"type\":\"com.example.Child\"}]}",
              List.of(new SchemaReference("child.avsc", referenceSubject, version)),
              Map.of("child.avsc", child.canonicalString()),
              null
          );
        }
        case JSON -> {
          JsonSchema child = new JsonSchema(
              "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"string\"}},"
                  + "\"required\":[\"id\"]}");
          trackingClient.register(referenceSubject, child);
          int version = trackingClient.getLatestSchemaMetadata(referenceSubject).getVersion();
          yield new JsonSchema(
              "{\"type\":\"object\",\"properties\":{\"child\":{\"$ref\":\"child.json\"}},"
                  + "\"required\":[\"child\"]}",
              List.of(new SchemaReference("child.json", referenceSubject, version)),
              Map.of("child.json", child.canonicalString()),
              null
          );
        }
        case PROTOBUF -> {
          ProtobufSchema child = new ProtobufSchema(
              "syntax = \"proto3\"; package com.example; message Child { string id = 1; }");
          trackingClient.register(referenceSubject, child);
          int version = trackingClient.getLatestSchemaMetadata(referenceSubject).getVersion();
          yield new ProtobufSchema(
              "syntax = \"proto3\"; package com.example; import \"child.proto\"; "
                  + "message Envelope { Child child = 1; }",
              List.of(new SchemaReference("child.proto", referenceSubject, version)),
              Map.of("child.proto", child.canonicalString()),
              null,
              null
          );
        }
      };
    }
  }

}
