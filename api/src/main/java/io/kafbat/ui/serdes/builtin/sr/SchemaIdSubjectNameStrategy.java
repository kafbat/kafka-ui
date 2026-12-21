package io.kafbat.ui.serdes.builtin.sr;

import io.confluent.kafka.schemaregistry.ParsedSchema;
import io.confluent.kafka.serializers.subject.TopicNameStrategy;

public class SchemaIdSubjectNameStrategy extends TopicNameStrategy {
  @Override
  public String subjectName(String topic, boolean isKey, ParsedSchema schema) {
    return null;
  }
}
