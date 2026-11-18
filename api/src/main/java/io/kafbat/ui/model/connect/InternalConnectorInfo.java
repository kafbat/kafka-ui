package io.kafbat.ui.model.connect;

import io.kafbat.ui.model.ConnectorDTO;
import io.kafbat.ui.model.TaskDTO;
import io.kafbat.ui.service.metrics.scrape.KafkaConnectState.MirrorSourceOffset;
import java.util.List;
import java.util.Map;
import lombok.Builder;
import lombok.Data;

@Data
@Builder(toBuilder = true)
public class InternalConnectorInfo {
  private final ConnectorDTO connector;
  private final Map<String, Object> config;
  private final List<TaskDTO> tasks;
  private final List<String> topics;
  private final String consumer;
  private final List<MirrorSourceOffset> mirrorSourceOffsets;
}
