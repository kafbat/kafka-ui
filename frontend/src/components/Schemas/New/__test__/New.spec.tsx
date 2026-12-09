import React from 'react';
import New from 'components/Schemas/New/New';
import { render, WithRoute } from 'lib/testHelpers';
import { clusterSchemaNewPath } from 'lib/paths';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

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
});
