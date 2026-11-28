package io.kafbat.ui.mapper;

import static org.assertj.core.api.Assertions.assertThat;

import io.kafbat.ui.config.auth.OAuthProperties;
import io.kafbat.ui.util.DynamicConfigOperations.PropertiesStructure;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.boot.security.oauth2.server.resource.autoconfigure.OAuth2ResourceServerProperties;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;

class DynamicConfigMapperTest {

  @Test
  void resourceServerSurvivesRoundTrip() throws Exception {
    var resourceServer = new OAuth2ResourceServerProperties();
    resourceServer.getJwt().setIssuerUri("https://issuer.example.com");
    resourceServer.getJwt().setJwkSetUri("https://issuer.example.com/jwks");
    resourceServer.getJwt().setAudiences(List.of("kafka-ui"));
    resourceServer.getJwt().setPublicKeyLocation(new FileSystemResource("/keys/public.pem"));
    resourceServer.getOpaquetoken().setIntrospectionUri("https://issuer.example.com/introspect");

    var result = roundTrip(resourceServer);
    assertThat(result)
        .usingRecursiveComparison()
        .ignoringFields("jwt.publicKeyLocation")
        .isEqualTo(resourceServer);
    assertThat(result.getJwt().getPublicKeyLocation().getURI())
        .isEqualTo(resourceServer.getJwt().getPublicKeyLocation().getURI());
  }

  @Test
  void missingClasspathPublicKeyLocationSurvivesRoundTrip() {
    var resourceServer = new OAuth2ResourceServerProperties();
    resourceServer.getJwt().setPublicKeyLocation(new ClassPathResource("missing.pem"));

    assertThat(roundTrip(resourceServer).getJwt().getPublicKeyLocation().getDescription())
        .isEqualTo("class path resource [missing.pem]");
  }

  @Test
  void resourceServerWithoutPublicKeyLocationSurvivesRoundTrip() {
    var resourceServer = new OAuth2ResourceServerProperties();
    resourceServer.getJwt().setIssuerUri("https://issuer.example.com");

    assertThat(roundTrip(resourceServer))
        .usingRecursiveComparison()
        .isEqualTo(resourceServer);
  }

  private static OAuth2ResourceServerProperties roundTrip(OAuth2ResourceServerProperties resourceServer) {
    var oauth2 = new OAuthProperties();
    oauth2.setResourceServer(resourceServer);
    var properties = PropertiesStructure.builder()
        .auth(PropertiesStructure.Auth.builder().oauth2(oauth2).build())
        .build();

    var mapper = new DynamicConfigMapperImpl();
    return mapper.fromDto(mapper.toDto(properties)).getAuth().getOauth2().getResourceServer();
  }
}
