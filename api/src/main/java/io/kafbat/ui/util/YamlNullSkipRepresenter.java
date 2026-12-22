package io.kafbat.ui.util;

import java.time.Duration;
import java.util.Map;
import lombok.SneakyThrows;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.yaml.snakeyaml.DumperOptions;
import org.yaml.snakeyaml.introspector.Property;
import org.yaml.snakeyaml.nodes.MappingNode;
import org.yaml.snakeyaml.nodes.NodeTuple;
import org.yaml.snakeyaml.nodes.Tag;
import org.yaml.snakeyaml.representer.Representer;

// representer, that skips fields with null values
public class YamlNullSkipRepresenter extends Representer {
  public YamlNullSkipRepresenter(DumperOptions options) {
    super(options);
    this.representers.put(Duration.class, data -> this.representScalar(Tag.STR, data.toString()));
    this.multiRepresenters.put(Resource.class, data -> this.representScalar(Tag.STR, location((Resource) data)));
  }

  @SneakyThrows
  public static String location(Resource resource) {
    return resource instanceof ClassPathResource classpath
        ? ResourceLoader.CLASSPATH_URL_PREFIX + classpath.getPath()
        : resource.getURI().toString();
  }

  @Override
  protected NodeTuple representJavaBeanProperty(Object javaBean,
                                                Property property,
                                                Object propertyValue,
                                                Tag customTag) {
    if (propertyValue == null) {
      return null; // if value of property is null, ignore it.
    }
    NodeTuple tuple = super.representJavaBeanProperty(javaBean, property, propertyValue, customTag);
    // Spring reads an empty object back as "", which doesn't bind to a bean
    boolean emptyBean = !(propertyValue instanceof Map)
        && tuple.getValueNode() instanceof MappingNode node
        && node.getValue().isEmpty();
    return emptyBean ? null : tuple;
  }
}
