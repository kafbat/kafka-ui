package io.kafbat.ui.model.rbac;

import static com.google.common.base.Preconditions.checkArgument;

import jakarta.annotation.Nullable;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import lombok.AccessLevel;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.Setter;
import lombok.ToString;
import org.apache.commons.lang3.StringUtils;

@Data
public class Role {

  private static final int CLUSTER_PATTERN_FLAGS = Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE;

  String name;
  List<String> clusters = new ArrayList<>();
  List<String> clusterPatterns = new ArrayList<>();
  @Getter(AccessLevel.NONE)
  @Setter(AccessLevel.NONE)
  @ToString.Exclude
  @EqualsAndHashCode.Exclude
  List<Pattern> compiledClusterPatterns;
  List<Subject> subjects = new ArrayList<>();
  List<Permission> permissions = new ArrayList<>();

  public void validate() {
    boolean hasClusters = clusters != null && !clusters.isEmpty();
    boolean hasPatterns = clusterPatterns != null && !clusterPatterns.isEmpty();
    checkArgument(hasClusters || hasPatterns, "Role clusters or clusterPatterns cannot be empty");
    this.compiledClusterPatterns = compileClusterPatterns(clusterPatterns);
    if (subjects == null || subjects.isEmpty()) {
      throw new IllegalArgumentException("Role subjects cannot be empty");
    }
    if (permissions != null) {
      permissions.forEach(Permission::validate);
      permissions.forEach(Permission::transform);
    }
    subjects.forEach(Subject::validate);
  }

  /**
   * Checks whether the given cluster name matches any configured literal cluster name
   * (or {@code "*"} wildcard) in {@link #clusters}, or any configured regular expression
   * in {@link #clusterPatterns} (case-insensitively with Unicode support).
   */
  public boolean clusterMatches(@Nullable String clusterName) {
    if (StringUtils.isEmpty(clusterName)) {
      return false;
    }
    if (clusters != null && clusters.stream()
        .anyMatch(cluster -> "*".equals(cluster) || clusterName.equalsIgnoreCase(cluster))) {
      return true;
    }
    if (clusterPatterns == null || clusterPatterns.isEmpty()) {
      return false;
    }
    List<Pattern> patterns = compiledClusterPatterns != null
        ? compiledClusterPatterns
        : compileClusterPatterns(clusterPatterns);
    return patterns.stream().anyMatch(p -> p.matcher(clusterName).matches());
  }

  private static List<Pattern> compileClusterPatterns(@Nullable List<String> patterns) {
    if (patterns == null || patterns.isEmpty()) {
      return List.of();
    }
    return patterns.stream()
        .map(pattern -> Pattern.compile(pattern, CLUSTER_PATTERN_FLAGS))
        .toList();
  }
}
