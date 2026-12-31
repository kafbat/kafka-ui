import React, { useContext, useMemo, useState } from 'react';
import { Row } from '@tanstack/react-table';
import {
  Action,
  ConsumerGroup,
  ConsumerGroupDetails,
  ConsumerGroupOffsetsReset,
  ConsumerGroupOffsetsResetType,
  ConsumerGroupState,
  ResourceType,
} from 'generated-sources';
import { consumerGroupsApiClient } from 'lib/api';
import { apiFetch, showAlert, showSuccessAlert } from 'lib/errorHandling';
import { ClusterNameRoute } from 'lib/paths';
import { isPermitted } from 'lib/permissions';
import { useUserInfo } from 'lib/hooks/useUserInfo';
import useAppParams from 'lib/hooks/useAppParams';
import { useQueryClient } from '@tanstack/react-query';
import ClusterContext from 'components/contexts/ClusterContext';
import { ActionCanButton } from 'components/common/ActionComponent';
import Modal from 'components/common/Modal/Modal';
import { Button } from 'components/common/Button/Button';
import Input from 'components/common/Input/Input';

type BatchAction = 'delete' | 'reset';

interface BatchActionsBarProps {
  rows: Row<ConsumerGroup>[];
  resetRowSelection(): void;
}

interface BatchFailure {
  target: string;
  message: string;
}

interface BatchResult {
  completed: number;
  failures: BatchFailure[];
}

const resetTypes = [
  ConsumerGroupOffsetsResetType.EARLIEST,
  ConsumerGroupOffsetsResetType.LATEST,
  ConsumerGroupOffsetsResetType.TIMESTAMP,
];

const isBatchActionEligible = (state?: ConsumerGroupState) =>
  state === ConsumerGroupState.EMPTY || state === ConsumerGroupState.DEAD;

const getErrorMessage = (error: unknown) => {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Unexpected error';
};

export const getLocalDateTime = (date = new Date()) => {
  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000
  );
  return localDate.toISOString().slice(0, 16);
};

const BatchActionsBar: React.FC<BatchActionsBarProps> = ({
  rows,
  resetRowSelection,
}) => {
  const { clusterName } = useAppParams<ClusterNameRoute>();
  const { isReadOnly } = useContext(ClusterContext);
  const { roles, rbacFlag } = useUserInfo();
  const queryClient = useQueryClient();
  const selectedGroups = rows
    .map(({ original }) => original)
    .filter(({ state }) => isBatchActionEligible(state));
  const [action, setAction] = useState<BatchAction | null>(null);
  const [resetType, setResetType] = useState<ConsumerGroupOffsetsResetType>(
    ConsumerGroupOffsetsResetType.EARLIEST
  );
  const [timestamp, setTimestamp] = useState(getLocalDateTime);
  const [confirmation, setConfirmation] = useState('');
  const [isWorking, setIsWorking] = useState(false);

  const canDeleteSelectedGroups = useMemo(
    () =>
      selectedGroups.length > 0 &&
      selectedGroups.every(({ groupId }) =>
        isPermitted({
          roles,
          resource: ResourceType.CONSUMER,
          action: Action.DELETE,
          value: groupId,
          clusterName,
          rbacFlag,
        })
      ),
    [clusterName, rbacFlag, roles, selectedGroups]
  );

  const canResetSelectedGroups = useMemo(
    () =>
      selectedGroups.length > 0 &&
      selectedGroups.every(({ groupId }) =>
        isPermitted({
          roles,
          resource: ResourceType.CONSUMER,
          action: Action.RESET_OFFSETS,
          value: groupId,
          clusterName,
          rbacFlag,
        })
      ),
    [clusterName, rbacFlag, roles, selectedGroups]
  );

  const closeModal = () => {
    if (isWorking) return;
    setAction(null);
    setConfirmation('');
  };

  const deleteSelectedGroups = async (): Promise<BatchResult> => {
    const results = await Promise.all(
      selectedGroups.map(async ({ groupId }) => {
        try {
          const currentGroup = await apiFetch(() =>
            consumerGroupsApiClient.getConsumerGroup({
              clusterName,
              id: groupId,
            })
          );
          if (!isBatchActionEligible(currentGroup.state)) {
            return {
              target: groupId,
              message: 'Group is no longer empty or dead.',
            };
          }

          await apiFetch(() =>
            consumerGroupsApiClient.deleteConsumerGroup({
              clusterName,
              id: groupId,
            })
          );
          return null;
        } catch (error) {
          return {
            target: groupId,
            message: getErrorMessage(error),
          };
        }
      })
    );

    const failures = results.filter(
      (result): result is BatchFailure => result !== null
    );

    return {
      completed: selectedGroups.length - failures.length,
      failures,
    };
  };

  const resetSelectedGroups = async (): Promise<BatchResult> => {
    const resetToTimestamp =
      resetType === ConsumerGroupOffsetsResetType.TIMESTAMP
        ? new Date(timestamp).getTime()
        : undefined;

    const groupResults = await Promise.all(
      selectedGroups.map(async ({ groupId }) => {
        let groupDetails: ConsumerGroupDetails;
        try {
          groupDetails = await apiFetch(() =>
            consumerGroupsApiClient.getConsumerGroup({
              clusterName,
              id: groupId,
            })
          );
        } catch (error) {
          return {
            completed: 0,
            failures: [{ target: groupId, message: getErrorMessage(error) }],
          };
        }

        if (!isBatchActionEligible(groupDetails.state)) {
          return {
            completed: 0,
            failures: [
              {
                target: groupId,
                message: 'Group is no longer empty or dead.',
              },
            ],
          };
        }

        const topics = Array.from(
          new Set(groupDetails.partitions?.map(({ topic }) => topic) ?? [])
        );

        if (topics.length === 0) {
          return {
            completed: 0,
            failures: [
              {
                target: groupId,
                message: 'No topic offsets are available to reset.',
              },
            ],
          };
        }

        const topicResults = await Promise.all(
          topics.map(async (topic) => {
            const request: ConsumerGroupOffsetsReset = {
              topic,
              resetType,
              ...(resetToTimestamp === undefined ? {} : { resetToTimestamp }),
            };

            try {
              await apiFetch(() =>
                consumerGroupsApiClient.resetConsumerGroupOffsets({
                  clusterName,
                  id: groupId,
                  consumerGroupOffsetsReset: request,
                })
              );
              return { completed: 1, failures: [] as BatchFailure[] };
            } catch (error) {
              return {
                completed: 0,
                failures: [
                  {
                    target: `${groupId} / ${topic}`,
                    message: getErrorMessage(error),
                  },
                ],
              };
            }
          })
        );

        return topicResults.reduce<BatchResult>(
          (result, topicResult) => ({
            completed: result.completed + topicResult.completed,
            failures: result.failures.concat(topicResult.failures),
          }),
          { completed: 0, failures: [] }
        );
      })
    );

    return groupResults.reduce<BatchResult>(
      (result, groupResult) => ({
        completed: result.completed + groupResult.completed,
        failures: result.failures.concat(groupResult.failures),
      }),
      { completed: 0, failures: [] }
    );
  };

  const handleConfirm = async () => {
    if (!action || isWorking) return;

    setIsWorking(true);

    try {
      const result =
        action === 'delete'
          ? await deleteSelectedGroups()
          : await resetSelectedGroups();

      if (result.completed > 0) {
        showSuccessAlert({
          message:
            action === 'delete'
              ? `${result.completed} consumer group(s) deleted.`
              : `${result.completed} topic offset reset(s) completed.`,
        });
      }

      if (result.failures.length > 0) {
        showAlert('error', {
          title: 'Some batch actions failed',
          message: (
            <ul>
              {result.failures.map(({ target, message }) => (
                <li key={`${target}-${message}`}>
                  {target}: {message}
                </li>
              ))}
            </ul>
          ),
        });
      }

      await queryClient.invalidateQueries({
        queryKey: ['clusters', clusterName, 'consumerGroups'],
      });
      resetRowSelection();
    } catch (error) {
      showAlert('error', {
        title: 'Batch action failed',
        message: getErrorMessage(error),
      });
    } finally {
      setIsWorking(false);
      setAction(null);
      setConfirmation('');
    }
  };

  const expectedConfirmation = action === 'delete' ? 'DELETE' : 'RESET';
  const timestampIsValid =
    action !== 'reset' ||
    resetType !== ConsumerGroupOffsetsResetType.TIMESTAMP ||
    Number.isFinite(new Date(timestamp).getTime());
  const canConfirm =
    confirmation === expectedConfirmation &&
    timestampIsValid &&
    selectedGroups.length > 0 &&
    !isWorking;

  return (
    <>
      <ActionCanButton
        buttonSize="M"
        buttonType="secondary"
        disabled={selectedGroups.length === 0 || isWorking}
        canDoAction={!isReadOnly && canResetSelectedGroups}
        onClick={() => setAction('reset')}
      >
        Reset selected offsets
      </ActionCanButton>
      <ActionCanButton
        buttonSize="M"
        buttonType="danger"
        disabled={selectedGroups.length === 0 || isWorking}
        canDoAction={!isReadOnly && canDeleteSelectedGroups}
        onClick={() => setAction('delete')}
      >
        Delete selected consumer groups
      </ActionCanButton>
      <Modal
        isOpen={action !== null}
        onClose={closeModal}
        title={
          action === 'delete'
            ? 'Delete consumer groups'
            : 'Reset consumer group offsets'
        }
        maxWidth="560px"
        footer={
          <>
            <Button
              buttonType="secondary"
              buttonSize="M"
              onClick={closeModal}
              disabled={isWorking}
            >
              Cancel
            </Button>
            <Button
              buttonType="danger"
              buttonSize="M"
              onClick={handleConfirm}
              disabled={!canConfirm}
              inProgress={isWorking}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p>
          {action === 'delete'
            ? 'Deleting a consumer group is permanent. Confirm that the selected groups are empty or dead.'
            : 'The selected reset type will apply to every topic with offsets for each selected group.'}
        </p>
        <ul>
          {selectedGroups.map(({ groupId }) => (
            <li key={groupId}>{groupId}</li>
          ))}
        </ul>
        {action === 'reset' && (
          <>
            <label htmlFor="consumer-group-reset-type">Reset offsets to</label>
            <select
              id="consumer-group-reset-type"
              value={resetType}
              onChange={(event) => {
                const nextType = resetTypes.find(
                  (type) => type === event.currentTarget.value
                );
                if (nextType) setResetType(nextType);
              }}
            >
              {resetTypes.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
            {resetType === ConsumerGroupOffsetsResetType.TIMESTAMP && (
              <Input
                type="datetime-local"
                label="Timestamp"
                value={timestamp}
                onChange={(event) => setTimestamp(event.currentTarget.value)}
              />
            )}
          </>
        )}
        <Input
          label={`Type ${expectedConfirmation} to confirm`}
          value={confirmation}
          onChange={(event) => setConfirmation(event.currentTarget.value)}
        />
      </Modal>
    </>
  );
};

export default BatchActionsBar;
