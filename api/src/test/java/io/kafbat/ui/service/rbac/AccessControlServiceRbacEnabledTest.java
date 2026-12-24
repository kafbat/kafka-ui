package io.kafbat.ui.service.rbac;

import static io.kafbat.ui.service.rbac.MockedRbacUtils.ADMIN_ROLE;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.CONNECT_NAME;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.CONSUMER_GROUP_NAME;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.DEV_CLUSTER;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.DEV_ROLE;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.PROD_CLUSTER;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.SCHEMA_NAME;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.TOPIC_NAME;
import static io.kafbat.ui.service.rbac.MockedRbacUtils.getAccessContext;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.kafbat.ui.AbstractIntegrationTest;
import io.kafbat.ui.config.auth.RbacUser;
import io.kafbat.ui.config.auth.RoleBasedAccessControlProperties;
import io.kafbat.ui.model.ClusterDTO;
import io.kafbat.ui.model.ConnectDTO;
import io.kafbat.ui.model.InternalTopic;
import io.kafbat.ui.model.rbac.AccessContext;
import io.kafbat.ui.model.rbac.Permission;
import io.kafbat.ui.model.rbac.Resource;
import io.kafbat.ui.model.rbac.Role;
import io.kafbat.ui.model.rbac.Subject;
import io.kafbat.ui.model.rbac.permission.TopicAction;
import io.kafbat.ui.model.rbac.provider.Provider;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.mockito.MockitoAnnotations;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.util.ReflectionTestUtils;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

/**
 * Test cases for AccessControlService when RBAC is enabled.
 */
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class AccessControlServiceRbacEnabledTest extends AbstractIntegrationTest {

  @Autowired
  AccessControlService accessControlService;

  @Mock
  SecurityContext securityContext;

  @Mock
  Authentication authentication;

  @Mock
  RbacUser user;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    // Mock roles
    List<Role> roles = List.of(
        MockedRbacUtils.getAdminRole(),
        MockedRbacUtils.getDevRole()
    );
    RoleBasedAccessControlProperties properties = mock();
    when(properties.getRoles()).thenReturn(roles);

    ReflectionTestUtils.setField(accessControlService, "properties", properties);
    ReflectionTestUtils.setField(accessControlService, "rbacEnabled", true);

    // Mock security context
    when(securityContext.getAuthentication()).thenReturn(authentication);
    when(authentication.getPrincipal()).thenReturn(user);
  }

  public void withSecurityContext(Runnable runnable) {
    try (MockedStatic<ReactiveSecurityContextHolder> ctxHolder = Mockito.mockStatic(
        ReactiveSecurityContextHolder.class)) {
      // Mock static method to get security context
      ctxHolder.when(ReactiveSecurityContextHolder::getContext).thenReturn(Mono.just(securityContext));
      runnable.run();
    }
  }

  @Test
  void validateAccess() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(ADMIN_ROLE));
      AccessContext context = getAccessContext(PROD_CLUSTER, true);
      Mono<Void> validateAccessMono = accessControlService.validateAccess(context);
      StepVerifier.create(validateAccessMono)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void validateAccess_deniedCluster() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      AccessContext context = getAccessContext(PROD_CLUSTER, true);
      Mono<Void> validateAccessMono = accessControlService.validateAccess(context);
      StepVerifier.create(validateAccessMono)
          .expectErrorMatches(e -> e instanceof AccessDeniedException)
          .verify();
    });
  }

  @Test
  void validateAccess_deniedResourceNotAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(ADMIN_ROLE));
      AccessContext context = getAccessContext(PROD_CLUSTER, false);
      Mono<Void> validateAccessMono = accessControlService.validateAccess(context);
      StepVerifier.create(validateAccessMono)
          .expectErrorMatches(e -> e instanceof AccessDeniedException)
          .verify();
    });
  }

  @Test
  void validateAccess_deniedPrincipalWithoutGroupMapping() {
    withSecurityContext(() -> {
      when(authentication.getPrincipal()).thenReturn(new Object());
      AccessContext context = getAccessContext(PROD_CLUSTER, true);
      Mono<Void> validateAccessMono = accessControlService.validateAccess(context);
      StepVerifier.create(validateAccessMono)
          .expectErrorMatches(e -> e instanceof AccessDeniedException)
          .verify();
    });
  }

  @Test
  void validateAccess_deniedNoSecurityContext() {
    AccessContext context = getAccessContext(PROD_CLUSTER, true);
    Mono<Void> validateAccessMono = accessControlService.validateAccess(context);
    StepVerifier.create(validateAccessMono)
        .expectErrorMatches(e -> e instanceof AccessDeniedException)
        .verify();
  }

  @Test
  void isClusterAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(ADMIN_ROLE));
      ClusterDTO clusterDto = new ClusterDTO();
      clusterDto.setName(PROD_CLUSTER);
      Mono<Boolean> clusterAccessibleMono = accessControlService.isClusterAccessible(clusterDto);
      StepVerifier.create(clusterAccessibleMono)
          .expectNext(true)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isClusterAccessible_deniedCluster() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      ClusterDTO clusterDto = new ClusterDTO();
      clusterDto.setName(PROD_CLUSTER);
      Mono<Boolean> clusterAccessibleMono = accessControlService.isClusterAccessible(clusterDto);
      StepVerifier.create(clusterAccessibleMono)
          .expectNext(false)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void filterViewableTopics() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      List<InternalTopic> topics = List.of(
          InternalTopic.builder()
              .name(TOPIC_NAME)
              .build()
      );
      Mono<List<InternalTopic>> filterTopicsMono = accessControlService.filterViewableTopics(topics, DEV_CLUSTER);
      StepVerifier.create(filterTopicsMono)
          .expectNextMatches(responseTopics -> responseTopics.stream().anyMatch(t -> t.getName().equals(TOPIC_NAME)))
          .expectComplete()
          .verify();
    });
  }

  @Test
  void filterViewableTopics_notAccessibleTopic() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      List<InternalTopic> topics = List.of(
          InternalTopic.builder()
              .name("some other topic")
              .build()
      );
      Mono<List<InternalTopic>> filterTopicsMono = accessControlService.filterViewableTopics(topics, DEV_CLUSTER);
      StepVerifier.create(filterTopicsMono)
          .expectNextMatches(List::isEmpty)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isConsumerGroupAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isConsumerGroupAccessible(CONSUMER_GROUP_NAME, DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(true)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isConsumerGroupAccessible_notAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isConsumerGroupAccessible("SOME OTHER CONSUMER", DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(false)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isSchemaAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isSchemaAccessible(SCHEMA_NAME, DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(true)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isSchemaAccessible_notAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isSchemaAccessible("SOME OTHER SCHEMA", DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(false)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isConnectAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isConnectAccessible(CONNECT_NAME, DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(true)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isConnectAccessible_notAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isConnectAccessible("SOME OTHER CONNECT", DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(false)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isConnectAccessible_connectDto() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      ConnectDTO connectDto = new ConnectDTO()
          .name(CONNECT_NAME);
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isConnectAccessible(connectDto, DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(true)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void isConnectAccessible_connectDto_notAccessible() {
    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of(DEV_ROLE));
      ConnectDTO connectDto = new ConnectDTO()
          .name("SOME OTHER CONNECT");
      Mono<Boolean> consumerGroupAccessibleMono =
          accessControlService.isConnectAccessible(connectDto, DEV_CLUSTER);
      StepVerifier.create(consumerGroupAccessibleMono)
          .expectNext(false)
          .expectComplete()
          .verify();
    });
  }

  @Test
  void testGetRoles() {
    List<Role> roles = accessControlService.getRoles();
    assertThat(roles).hasSize(2)
        .anyMatch(role -> role.getName().equals(DEV_ROLE))
        .anyMatch(role -> role.getName().equals(ADMIN_ROLE));
  }

  @Test
  void isClusterAccessible_wildcardCluster() {
    Role wildcardRole = createTopicViewerRole("wildcard_role", List.of("*"), List.of());
    RoleBasedAccessControlProperties customProperties = new RoleBasedAccessControlProperties();
    customProperties.setRoles(List.of(wildcardRole));
    ReflectionTestUtils.setField(accessControlService, "properties", customProperties);

    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of("wildcard_role"));
      for (String clusterName : List.of(PROD_CLUSTER, "dynamic-cluster-1")) {
        ClusterDTO clusterDto = new ClusterDTO();
        clusterDto.setName(clusterName);
        StepVerifier.create(accessControlService.isClusterAccessible(clusterDto))
            .expectNext(true)
            .expectComplete()
            .verify();
      }
    });
  }

  @Test
  void validateAccess_regexClusterPattern() {
    Role prodRegexRole = createTopicViewerRole("prod_regex_role", List.of(), List.of("prod-.*"));
    RoleBasedAccessControlProperties customProperties = new RoleBasedAccessControlProperties();
    customProperties.setRoles(List.of(prodRegexRole));
    ReflectionTestUtils.setField(accessControlService, "properties", customProperties);

    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of("prod_regex_role"));
      AccessContext allowedContext = AccessContext.builder()
          .cluster("prod-eu")
          .topicActions("orders", TopicAction.VIEW)
          .build();
      StepVerifier.create(accessControlService.validateAccess(allowedContext))
          .expectComplete()
          .verify();

      AccessContext deniedContext = AccessContext.builder()
          .cluster("dev-eu")
          .topicActions("orders", TopicAction.VIEW)
          .build();
      StepVerifier.create(accessControlService.validateAccess(deniedContext))
          .expectErrorMatches(e -> e instanceof AccessDeniedException)
          .verify();
    });
  }

  @Test
  void validateAccess_literalClusterWithDotDoesNotMatchOtherCharacters() {
    Role literalRole = createTopicViewerRole("literal_dot_role", List.of("prod.eu"), List.of());
    RoleBasedAccessControlProperties customProperties = new RoleBasedAccessControlProperties();
    customProperties.setRoles(List.of(literalRole));
    ReflectionTestUtils.setField(accessControlService, "properties", customProperties);

    withSecurityContext(() -> {
      when(user.groups()).thenReturn(List.of("literal_dot_role"));
      AccessContext allowedContext = AccessContext.builder()
          .cluster("prod.eu")
          .topicActions("orders", TopicAction.VIEW)
          .build();
      StepVerifier.create(accessControlService.validateAccess(allowedContext))
          .expectComplete()
          .verify();

      AccessContext deniedContext = AccessContext.builder()
          .cluster("prod-eu")
          .topicActions("orders", TopicAction.VIEW)
          .build();
      StepVerifier.create(accessControlService.validateAccess(deniedContext))
          .expectErrorMatches(e -> e instanceof AccessDeniedException)
          .verify();
    });
  }

  private Role createTopicViewerRole(String roleName, List<String> clusters, List<String> clusterPatterns) {
    Subject subject = new Subject();
    subject.setProvider(Provider.LDAP);
    subject.setType("group");
    subject.setValue("kafbat.group");

    Permission permission = new Permission();
    permission.setResource(Resource.TOPIC.name());
    permission.setValue(".*");
    permission.setActions(List.of(TopicAction.VIEW.name()));

    Role role = new Role();
    role.setName(roleName);
    role.setClusters(clusters);
    role.setClusterPatterns(clusterPatterns);
    role.setSubjects(List.of(subject));
    role.setPermissions(List.of(permission));
    role.validate();
    return role;
  }

}
