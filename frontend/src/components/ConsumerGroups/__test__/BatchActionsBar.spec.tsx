import React from 'react';
import { Row } from '@tanstack/react-table';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ConsumerGroup,
  ConsumerGroupOffsetsResetType,
} from 'generated-sources';
import { consumerGroupsApiClient } from 'lib/api';
import { render } from 'lib/testHelpers';
import BatchActionsBar from 'components/ConsumerGroups/BatchActionsBar';

jest.mock('lib/api', () => ({
  consumerGroupsApiClient: {
    deleteConsumerGroup: jest.fn(),
    getConsumerGroup: jest.fn(),
    resetConsumerGroupOffsets: jest.fn(),
  },
}));

jest.mock('lib/hooks/useAppParams', () => ({
  __esModule: true,
  default: () => ({ clusterName: 'cluster1' }),
}));

const deleteConsumerGroup = jest.mocked(
  consumerGroupsApiClient.deleteConsumerGroup
);
const getConsumerGroup = jest.mocked(consumerGroupsApiClient.getConsumerGroup);
const resetConsumerGroupOffsets = jest.mocked(
  consumerGroupsApiClient.resetConsumerGroupOffsets
);

const selectedRows = [
  {
    original: {
      groupId: 'group-1',
      state: 'EMPTY',
    },
  },
] as unknown as Row<ConsumerGroup>[];

describe('ConsumerGroups BatchActionsBar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    deleteConsumerGroup.mockResolvedValue(undefined);
    getConsumerGroup.mockResolvedValue({
      inherit: 'details',
      groupId: 'group-1',
      partitions: [
        { topic: 'orders', partition: 0 },
        { topic: 'orders', partition: 1 },
        { topic: 'payments', partition: 0 },
      ],
    });
    resetConsumerGroupOffsets.mockResolvedValue(undefined);
  });

  it('deletes only after the user types DELETE', async () => {
    render(
      <BatchActionsBar rows={selectedRows} resetRowSelection={jest.fn()} />
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Delete selected consumer groups' })
    );

    const confirmButton = screen.getByRole('button', { name: 'Confirm' });
    expect(confirmButton).toBeDisabled();
    expect(deleteConsumerGroup).not.toHaveBeenCalled();

    await userEvent.type(
      screen.getByLabelText('Type DELETE to confirm'),
      'DELETE'
    );
    await userEvent.click(confirmButton);

    await waitFor(() => {
      expect(deleteConsumerGroup).toHaveBeenCalledWith({
        clusterName: 'cluster1',
        id: 'group-1',
      });
    });
  });

  it('resets each topic once for every selected group', async () => {
    render(
      <BatchActionsBar rows={selectedRows} resetRowSelection={jest.fn()} />
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Reset selected offsets' })
    );
    await userEvent.type(
      screen.getByLabelText('Type RESET to confirm'),
      'RESET'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(resetConsumerGroupOffsets).toHaveBeenCalledTimes(2);
    });
    expect(resetConsumerGroupOffsets).toHaveBeenCalledWith({
      clusterName: 'cluster1',
      id: 'group-1',
      consumerGroupOffsetsReset: {
        topic: 'orders',
        resetType: ConsumerGroupOffsetsResetType.EARLIEST,
      },
    });
    expect(resetConsumerGroupOffsets).toHaveBeenCalledWith({
      clusterName: 'cluster1',
      id: 'group-1',
      consumerGroupOffsetsReset: {
        topic: 'payments',
        resetType: ConsumerGroupOffsetsResetType.EARLIEST,
      },
    });
  });
});
