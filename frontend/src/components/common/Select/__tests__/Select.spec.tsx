import Select, { SelectProps } from 'components/common/Select/Select';
import React from 'react';
import { render } from 'lib/testHelpers';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('react-hook-form', () => ({
  useFormContext: () => ({
    register: jest.fn(),
  }),
}));

const options = [
  { label: 'test-label1', value: 'test-value1', disabled: false },
  { label: 'test-label2', value: 'test-value2', disabled: true },
];

const renderComponent = (props?: Partial<SelectProps<string>>) =>
  render(<Select name="test" {...props} />);

describe('Custom Select', () => {
  describe('when isLive is not specified', () => {
    beforeEach(() => {
      renderComponent({
        options,
      });
    });

    const getListbox = () => screen.getByRole('listbox');
    const getOption = () => screen.getByRole('option');

    it('renders component', () => {
      expect(getListbox()).toBeInTheDocument();
    });

    it('show select options when select is being clicked', async () => {
      expect(getOption()).toBeInTheDocument();
      await userEvent.click(getListbox());
      expect(screen.getAllByRole('option')).toHaveLength(3);
    });

    it('checking select option change', async () => {
      const optionLabel = 'test-label1';

      await userEvent.click(getListbox());
      await userEvent.selectOptions(getListbox(), [optionLabel]);

      expect(getOption()).toHaveTextContent(optionLabel);
    });

    it('trying to select disabled option does not trigger change', async () => {
      const normalOptionLabel = 'test-label1';
      const disabledOptionLabel = 'test-label2';

      await userEvent.click(getListbox());
      await userEvent.selectOptions(getListbox(), [normalOptionLabel]);
      await userEvent.click(getListbox());
      await userEvent.selectOptions(getListbox(), [disabledOptionLabel]);

      expect(getOption()).toHaveTextContent(normalOptionLabel);
    });

    it('opens and selects an option with the keyboard', async () => {
      getListbox().focus();
      await userEvent.keyboard('{ArrowDown}');
      expect(screen.getAllByRole('option')).toHaveLength(3);
      await userEvent.keyboard('{Enter}');
      expect(getOption()).toHaveTextContent('test-label1');
      expect(getListbox()).toHaveFocus();
      await userEvent.keyboard('{ArrowDown}');
      expect(screen.getAllByRole('option')).toHaveLength(3);
    });

    it('moves to the last enabled option with ArrowUp from the listbox', async () => {
      renderComponent({
        options: [
          { label: 'first', value: 'first' },
          { label: 'middle', value: 'middle' },
          { label: 'last', value: 'last' },
        ],
      });
      const listbox = screen.getAllByRole('listbox')[1];
      listbox.focus();
      await userEvent.keyboard('{Enter}');
      await userEvent.keyboard('{ArrowUp}');
      expect(screen.getByText('last')).toHaveFocus();
    });
  });
});
