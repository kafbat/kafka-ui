package io.kafbat.ui.util;

import static io.kafbat.ui.util.DynamicConfigOperations.CONFIG_RELATED_UPLOADS_DIR_DEFAULT;
import static io.kafbat.ui.util.DynamicConfigOperations.CONFIG_RELATED_UPLOADS_DIR_PROPERTY;
import static io.kafbat.ui.util.DynamicConfigOperations.DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY;
import static io.kafbat.ui.util.DynamicConfigOperations.DYNAMIC_CONFIG_PATH_ENV_PROPERTY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.kafbat.ui.config.ClustersProperties;
import io.kafbat.ui.config.auth.OAuthProperties;
import jakarta.annotation.Nullable;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.security.oauth2.server.resource.autoconfigure.OAuth2ResourceServerProperties;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.codec.multipart.FilePart;
import reactor.core.publisher.Mono;

class DynamicConfigOperationsTest {

  private static final String SAMPLE_YAML_CONFIG = """
       kafka:
        clusters:
          - name: test
            bootstrapServers: localhost:9092
      """;

  private final ConfigurableApplicationContext ctxMock = mock(ConfigurableApplicationContext.class);
  private final ConfigurableEnvironment envMock = mock(ConfigurableEnvironment.class);

  private final DynamicConfigOperations ops = new DynamicConfigOperations(ctxMock);

  @TempDir
  private Path tmpDir;

  @BeforeEach
  void initMocks() {
    when(ctxMock.getEnvironment()).thenReturn(envMock);
  }

  @Test
  void initializerAddsDynamicPropertySourceIfAllEnvVarsAreSet() throws Exception {
    Path propsFilePath = tmpDir.resolve("props.yaml");
    Files.writeString(propsFilePath, SAMPLE_YAML_CONFIG, StandardOpenOption.CREATE);

    MutablePropertySources propertySources = new MutablePropertySources();
    propertySources.addFirst(new MapPropertySource("test", Map.of("testK", "testV")));

    when(envMock.getPropertySources()).thenReturn(propertySources);
    mockEnvWithVars(Map.of(
        DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY, "true",
        DYNAMIC_CONFIG_PATH_ENV_PROPERTY, propsFilePath.toString()
    ));

    DynamicConfigOperations.dynamicConfigPropertiesInitializer().initialize(ctxMock);

    assertThat(propertySources.size()).isEqualTo(2);
    assertThat(propertySources.stream())
        .element(0)
        .extracting(PropertySource::getName)
        .isEqualTo("dynamicProperties");
  }

  @ParameterizedTest
  @CsvSource({
      "false, /tmp/conf.yaml",
      "true, ",
      ", /tmp/conf.yaml",
      ",",
      "true, /tmp/conf.yaml", //vars set, but file doesn't exist
  })
  void initializerDoNothingIfAnyOfEnvVarsNotSet(@Nullable String enabledVar, @Nullable String pathVar) {
    var vars = new HashMap<String, Object>(); // using HashMap to keep null values
    vars.put(DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY, enabledVar);
    vars.put(DYNAMIC_CONFIG_PATH_ENV_PROPERTY, pathVar);
    mockEnvWithVars(vars);

    DynamicConfigOperations.dynamicConfigPropertiesInitializer().initialize(ctxMock);
    verify(envMock, times(0)).getPropertySources();
  }

  @ParameterizedTest
  @ValueSource(booleans = {true, false})
  void persistRewritesOrCreateConfigFile(boolean exists) throws Exception {
    Path propsFilePath = tmpDir.resolve("props.yaml");
    if (exists) {
      Files.writeString(propsFilePath, SAMPLE_YAML_CONFIG, StandardOpenOption.CREATE);
    }

    mockEnvWithVars(Map.of(
        DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY, "true",
        DYNAMIC_CONFIG_PATH_ENV_PROPERTY, propsFilePath.toString()
    ));

    var overrideProps = new ClustersProperties();
    var cluster = new ClustersProperties.Cluster();
    cluster.setName("newName");
    overrideProps.setClusters(List.of(cluster));

    ops.persist(
        DynamicConfigOperations.PropertiesStructure.builder()
            .kafka(overrideProps)
            .build()
    );

    assertThat(ops.loadDynamicPropertySource())
        .get()
        .extracting(ps -> ps.getProperty("kafka.clusters[0].name"))
        .isEqualTo("newName");
  }

  @Test
  void persistWritesPublicKeyLocationAsUri() throws Exception {
    Path propsFilePath = tmpDir.resolve("props.yaml");
    mockEnvWithVars(Map.of(
        DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY, "true",
        DYNAMIC_CONFIG_PATH_ENV_PROPERTY, propsFilePath.toString()
    ));

    var publicKey = new FileSystemResource(tmpDir.resolve("public.pem"));
    var oauth2 = new OAuthProperties();
    oauth2.setResourceServer(new OAuth2ResourceServerProperties());
    oauth2.getResourceServer().getJwt().setPublicKeyLocation(publicKey);

    ops.persist(
        DynamicConfigOperations.PropertiesStructure.builder()
            .auth(DynamicConfigOperations.PropertiesStructure.Auth.builder().oauth2(oauth2).build())
            .build()
    );

    assertThat(ops.loadDynamicPropertySource())
        .get()
        .extracting(ps -> ps.getProperty("auth.oauth2.resourceServer.jwt.publicKeyLocation"))
        .isEqualTo(publicKey.getURI().toString());
  }

  @Test
  void persistedJwtResourceServerBindsAfterRestart() {
    mockEnvWithVars(Map.of(
        DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY, "true",
        DYNAMIC_CONFIG_PATH_ENV_PROPERTY, tmpDir.resolve("props.yaml").toString()
    ));

    var oauth2 = new OAuthProperties();
    oauth2.setResourceServer(new OAuth2ResourceServerProperties());
    oauth2.getResourceServer().getJwt().setJwkSetUri("https://issuer.example.com/jwks");

    ops.persist(
        DynamicConfigOperations.PropertiesStructure.builder()
            .auth(DynamicConfigOperations.PropertiesStructure.Auth.builder().oauth2(oauth2).build())
            .build()
    );

    var saved = ConfigurationPropertySources.from(ops.loadDynamicPropertySource().orElseThrow());
    assertThat(new Binder(saved).bind("auth.oauth2", OAuthProperties.class).get().getResourceServer())
        .usingRecursiveComparison()
        .isEqualTo(oauth2.getResourceServer());
  }

  @Test
  void uploadStripsDirectoriesFromFileName() {
    when(envMock.getProperty(DYNAMIC_CONFIG_ENABLED_ENV_PROPERTY)).thenReturn("true");
    when(envMock.getProperty(CONFIG_RELATED_UPLOADS_DIR_PROPERTY, CONFIG_RELATED_UPLOADS_DIR_DEFAULT))
        .thenReturn(tmpDir.toString());
    FilePart file = mock(FilePart.class);
    when(file.filename()).thenReturn("../../evil.yaml");
    when(file.transferTo(any(Path.class))).thenReturn(Mono.empty());

    Path uploaded = ops.uploadConfigRelatedFile(file).block();

    assertThat(uploaded.getParent()).isEqualTo(tmpDir);
    assertThat(uploaded.getFileName().toString()).startsWith("evil.yaml-");
  }

  private void mockEnvWithVars(Map<String, Object> envVars) {
    envVars.forEach((k, v) -> when(envMock.getProperty(k)).thenReturn((String) v));
  }

}
