import React from 'react';
import { screen, within } from '@testing-library/react';
import { render } from 'lib/testHelpers';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router-dom';
import {
  useConsumerGroups,
  useGetConsumerGroupsLag,
} from 'lib/hooks/api/consumers';
import List from 'components/ConsumerGroups/List';
import { clusterConsumerGroupDetailsPath } from 'lib/paths';

// Mock hooks
jest.mock('lib/hooks/api/consumers', () => ({
  useConsumerGroups: jest.fn(),
  useGetConsumerGroupsLag: jest.fn(),
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useSearchParams: () => [new URLSearchParams(), jest.fn()],
  useNavigate: jest.fn(),
}));

const mockNavigate = jest.fn();
const mockUseNavigate = useNavigate as jest.Mock;
const mockUseConsumerGroups = useConsumerGroups as jest.Mock;
const mockUseConsumerGroupsLag = useGetConsumerGroupsLag as jest.Mock;

describe('ConsumerGroups List', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockUseNavigate.mockReturnValue(mockNavigate);
    mockUseConsumerGroups.mockImplementation(() => ({
      data: {
        consumerGroups: [
          {
            groupId: 'group1',
            consumerLag: 0,
            members: 1,
            topics: 1,
            coordinator: { id: 1 },
            state: 'STABLE',
          },
          {
            groupId: 'group2',
            consumerLag: null,
            members: 1,
            topics: 1,
            coordinator: { id: 2 },
            state: 'STABLE',
          },
          {
            groupId: 'empty-group',
            consumerLag: 0,
            members: 0,
            topics: 1,
            coordinator: { id: 3 },
            state: 'EMPTY',
          },
          {
            groupId: 'dead-group',
            consumerLag: 0,
            members: 0,
            topics: 1,
            coordinator: { id: 4 },
            state: 'DEAD',
          },
        ],
        pageCount: 1,
      },
      isSuccess: true,
      isFetching: false,
    }));

    mockUseConsumerGroupsLag.mockReturnValue({
      data: {
        consumerGroups: { group1: { lag: 0 }, group2: { lag: null } },
      },
      isSuccess: true,
      isFetching: false,
    });
  });

  it('renders consumer lag values correctly', () => {
    render(<List />);
    const tableRows = screen.getAllByRole('row');
    expect(tableRows[1]).toHaveTextContent('0');
    expect(tableRows[2]).toHaveTextContent('N/A');
  });

  it('only enables batch actions for empty or dead groups and requires typed confirmation', async () => {
    render(<List />);

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(5);
    expect(checkboxes[1]).toBeDisabled();
    expect(checkboxes[2]).toBeDisabled();
    expect(checkboxes[3]).toBeEnabled();
    expect(checkboxes[4]).toBeEnabled();

    await userEvent.click(checkboxes[3]);

    const deleteButton = screen.getByRole('button', {
      name: 'Delete selected consumer groups',
    });
    expect(deleteButton).toBeEnabled();
    await userEvent.click(deleteButton);

    expect(
      within(screen.getByRole('dialog')).getByText('empty-group')
    ).toBeInTheDocument();
    const confirmButton = screen.getByRole('button', { name: 'Confirm' });
    expect(confirmButton).toBeDisabled();
    await userEvent.type(
      screen.getByLabelText('Type DELETE to confirm'),
      'DELETE'
    );
    expect(confirmButton).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  });

  it('navigates to group details when clicking a row outside its checkbox', async () => {
    render(<List />);

    await userEvent.click(screen.getByRole('row', { name: /empty-group/ }));

    expect(mockNavigate).toHaveBeenCalledWith(
      clusterConsumerGroupDetailsPath(undefined, 'empty-group')
    );
  });
});
