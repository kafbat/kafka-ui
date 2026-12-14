import React from 'react';
import New from 'components/Schemas/New/New';
import { render, WithRoute } from 'lib/testHelpers';
import { clusterSchemaNewPath } from 'lib/paths';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { schemasApiClient } from 'lib/api';

const clusterName = 'local';
const subjectValue = 'subject';
const schemaValue = 'schema';

describe('New Component', () => {
  const renderComponent = async () => {
    render(
      <WithRoute path={clusterSchemaNewPath()}>
        <New />
      </WithRoute>,
      {
        initialEntries: [clusterSchemaNewPath(clusterName)],
      }
    );
  };

  beforeEach(async () => {
    await act(renderComponent);
  });

  it('renders component', async () => {
    expect(screen.getByText('Create')).toBeInTheDocument();
  });

  it('submit button will be disabled while form fields are not filled', () => {
    const submitBtn = screen.getByRole('button', { name: /submit/i });
    expect(submitBtn).toBeDisabled();
  });

  it('submit button will be enabled when form fields are filled', async () => {
    const subject = screen.getByPlaceholderText('Schema Name');
    const schema = screen.getAllByRole('textbox')[1];
    const [schemaTypeSelect, compatibilitySelect] =
      screen.getAllByRole('listbox');

    await userEvent.type(subject, subjectValue);
    await userEvent.type(schema, schemaValue);
    await userEvent.selectOptions(schemaTypeSelect, ['AVRO']);
    await userEvent.click(compatibilitySelect);
    await userEvent.click(screen.getByText('FULL'));

    const submitBtn = screen.getByRole('button', { name: /Submit/i });
    expect(submitBtn).toBeEnabled();
  });

  it('renders compatibility level selector with options', async () => {
    const [, compatibilitySelect] = screen.getAllByRole('listbox');
    await userEvent.click(compatibilitySelect);

    expect(screen.getByText('BACKWARD')).toBeInTheDocument();
    expect(screen.getByText('FULL')).toBeInTheDocument();
    expect(screen.getByText('NONE')).toBeInTheDocument();
  });

  it('retries only compatibility when updating it fails after creation', async () => {
    const create = jest
      .spyOn(schemasApiClient, 'createNewSchema')
      .mockResolvedValue({} as never);
    const update = jest
      .spyOn(schemasApiClient, 'updateSchemaCompatibilityLevel')
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce(undefined as never);

    await userEvent.type(
      screen.getByPlaceholderText('Schema Name'),
      subjectValue
    );
    await userEvent.type(screen.getAllByRole('textbox')[1], schemaValue);
    const compatibility = screen.getByRole('listbox', {
      name: 'Compatibility level',
    });
    await userEvent.click(compatibility);
    await userEvent.click(screen.getByText('FULL'));
    await userEvent.click(screen.getByRole('button', { name: /submit/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Schema created, but its compatibility level could not be saved'
    );
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenCalledTimes(1);
    jest.restoreAllMocks();
  });
});
