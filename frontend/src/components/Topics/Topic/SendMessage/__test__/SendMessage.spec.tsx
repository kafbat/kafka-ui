import React from 'react';
import SendMessage from 'components/Topics/Topic/SendMessage/SendMessage';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { render, WithRoute } from 'lib/testHelpers';
import { clusterTopicPath } from 'lib/paths';
import { validateBySchema } from 'components/Topics/Topic/SendMessage/utils';
import { internalTopicPayload } from 'lib/fixtures/topics';
import { useSendMessage, useTopicDetails } from 'lib/hooks/api/topics';
import { showAlert } from 'lib/errorHandling';
import { useSerdes } from 'lib/hooks/api/topicMessages';
import { serdesPayload } from 'lib/fixtures/topicMessages';
import { MessageFormData } from 'lib/interfaces/message';
import { TopicSerdeSuggestion } from 'generated-sources';

import Mock = jest.Mock;

jest.mock('json-schema-faker', () => ({
  generate: () => ({
    f1: -93251214,
    schema: 'enim sit in fugiat dolor',
    f2: 'deserunt culpa sunt',
  }),
  option: jest.fn(),
}));

jest.mock('components/Topics/Topic/SendMessage/utils', () => ({
  ...jest.requireActual('components/Topics/Topic/SendMessage/utils'),
  validateBySchema: jest.fn(),
}));

jest.mock('lib/errorHandling', () => ({
  ...jest.requireActual('lib/errorHandling'),
  showAlert: jest.fn(),
  showServerError: jest.fn(),
}));

jest.mock('lib/hooks/api/topics', () => ({
  useTopicDetails: jest.fn(),
  useSendMessage: jest.fn(),
}));

jest.mock('lib/hooks/api/topicMessages', () => ({
  useSerdes: jest.fn(),
}));

const clusterName = 'testCluster';
const topicPayloadMultiplePartitions = {
  ...internalTopicPayload,
  partitions: [
    {
      partition: 0,
      leader: 1,
      replicas: [{ broker: 1, leader: false, inSync: true }],
      offsetMax: 0,
      offsetMin: 0,
    },
    {
      partition: 1,
      leader: 1,
      replicas: [{ broker: 1, leader: false, inSync: true }],
      offsetMax: 0,
      offsetMin: 0,
    },
    {
      partition: 2,
      leader: 1,
      replicas: [{ broker: 1, leader: false, inSync: true }],
      offsetMax: 3,
      offsetMin: 0,
    },
    {
      partition: 3,
      leader: 1,
      replicas: [{ broker: 1, leader: false, inSync: true }],
      offsetMax: 0,
      offsetMin: 0,
    },
  ],
};
const topicName = topicPayloadMultiplePartitions.name;

const mockOnSubmit = jest.fn();

const serdesPayloadWithSchemaRegistry: TopicSerdeSuggestion = {
  key: [
    { name: 'String', preferred: false },
    { name: 'Int32', preferred: true, schema: '{"type":"integer"}' },
    {
      name: 'SchemaRegistry',
      preferred: false,
      parameters: [
        {
          name: 'subject',
          visibleName: 'subject',
          allowedValues: ['user-key', 'order-key'],
        },
      ],
      additionalProperties: {},
    },
  ],
  value: [
    { name: 'String', preferred: false },
    { name: 'Int64', preferred: true, schema: '{"type":"integer"}' },
    {
      name: 'SchemaRegistry',
      preferred: false,
      parameters: [
        {
          name: 'subject',
          visibleName: 'subject',
          allowedValues: ['user-value', 'order-value'],
        },
      ],
    },
  ],
};

const renderComponent = async (
  messageData?: Partial<MessageFormData> | null,
  searchParams?: string
) => {
  const basePath = clusterTopicPath(clusterName, topicName);
  const path = searchParams ? `${basePath}?${searchParams}` : basePath;
  render(
    <WithRoute path={clusterTopicPath()}>
      <SendMessage closeSidebar={mockOnSubmit} messageData={messageData} />
    </WithRoute>,
    { initialEntries: [path] }
  );
};

const renderAndSubmitData = async (error: string[] = []) => {
  await renderComponent();
  await userEvent.click(screen.getAllByRole('listbox')[0]);

  await userEvent.click(screen.getAllByRole('option')[1]);

  (validateBySchema as Mock).mockImplementation(() => error);
  const submitButton = screen.getByRole('button', {
    name: 'Produce Message',
  });
  await waitFor(() => expect(submitButton).toBeEnabled());
  await userEvent.click(submitButton);
};

describe('SendMessage', () => {
  const sendTopicMessageMock = jest.fn();
  beforeEach(() => {
    (useSendMessage as jest.Mock).mockImplementation(() => ({
      mutateAsync: sendTopicMessageMock,
    }));
    (useTopicDetails as jest.Mock).mockImplementation(() => ({
      data: topicPayloadMultiplePartitions,
    }));
    (useSerdes as jest.Mock).mockImplementation(() => ({
      data: serdesPayload,
    }));
    (validateBySchema as jest.Mock).mockImplementation(() => []);
  });

  describe('when schema is fetched', () => {
    it('calls sendTopicMessage on submit', async () => {
      await renderAndSubmitData();
      expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
      expect(mockOnSubmit).toHaveBeenCalledTimes(1);
    });

    it('should check and view validation error message when is not valid', async () => {
      await renderAndSubmitData(['error']);
      expect(sendTopicMessageMock).not.toHaveBeenCalled();
      expect(mockOnSubmit).not.toHaveBeenCalled();
    });
  });

  describe('when schema is empty', () => {
    it('renders if schema is not defined', async () => {
      await renderComponent();
      expect(screen.getAllByRole('textbox')[0].nodeValue).toBeNull();
    });
  });

  describe('when message data is provided', () => {
    const messageData: MessageFormData = {
      key: '123',
      content: 'test-content',
      headers: '{"header1": "value1"}',
      partition: 3,
      keySerde: 'Int32',
      valueSerde: 'String',
      keepContents: false,
    };

    it('should render form and produce message with prefilled values', async () => {
      await renderComponent(messageData);

      expect(
        screen.getByRole('listbox', {
          name: 'Partition',
        })
      ).toHaveTextContent('Partition #3');

      expect(
        screen.getByRole('listbox', {
          name: 'Key Serde',
        })
      ).toHaveTextContent(messageData.keySerde);

      expect(
        screen.getByRole('listbox', {
          name: 'Value Serde',
        })
      ).toHaveTextContent(messageData.valueSerde);

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
      expect(sendTopicMessageMock).toHaveBeenCalledWith({
        headers: { header1: 'value1' },
        key: messageData.key,
        keySerde: messageData.keySerde,
        partition: messageData.partition,
        value: messageData.content,
        valueSerde: messageData.valueSerde,
      });
    });

    it('should combine partial form data with default values', async () => {
      const partialData: Partial<MessageFormData> = {
        content: 'only-content',
      };

      await renderComponent(partialData);

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
      expect(sendTopicMessageMock).toHaveBeenCalledWith({
        headers: undefined,
        key: '{"f1":-93251214,"schema":"enim sit in fugiat dolor","f2":"deserunt culpa sunt"}',
        keySerde: 'Int32',
        partition: 0,
        value: partialData.content,
        valueSerde: 'Int64',
      });
    });

    it('should display correct partition in dropdown', async () => {
      await renderComponent(messageData);

      const partitionDropdown = screen.getByRole('listbox', {
        name: 'Partition',
      });
      expect(partitionDropdown).toHaveTextContent('Partition #3');
    });

    it('should close sidebar after submitting', async () => {
      (useSendMessage as jest.Mock).mockImplementation(() => ({
        mutateAsync: sendTopicMessageMock,
      }));

      await renderComponent(messageData);

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalled();
      });
    });
  });

  describe('when message data is null', () => {
    it('should render form with default values', async () => {
      await renderComponent();

      expect(
        screen.getByRole('listbox', {
          name: 'Partition',
        })
      ).toHaveTextContent('Partition #0');

      expect(
        screen.getByRole('listbox', {
          name: 'Key Serde',
        })
      ).toHaveTextContent('Int32');

      expect(
        screen.getByRole('listbox', {
          name: 'Value Serde',
        })
      ).toHaveTextContent('Int64');

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
      expect(sendTopicMessageMock).toHaveBeenCalledWith({
        headers: undefined,
        key: '{"f1":-93251214,"schema":"enim sit in fugiat dolor","f2":"deserunt culpa sunt"}',
        keySerde: 'Int32',
        partition: 0,
        value:
          '{"f1":-93251214,"schema":"enim sit in fugiat dolor","f2":"deserunt culpa sunt"}',
        valueSerde: 'Int64',
      });
    });

    it('should submit with empty form successfully', async () => {
      (useSendMessage as jest.Mock).mockImplementation(() => ({
        mutateAsync: sendTopicMessageMock,
      }));

      await renderComponent(null);

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      await waitFor(() => {
        expect(sendTopicMessageMock).toHaveBeenCalled();
        expect(mockOnSubmit).toHaveBeenCalled();
      });
    });
  });

  describe('URL search params', () => {
    it('should use keySerde from URL params', async () => {
      await renderComponent(null, 'keySerde=String');

      expect(
        screen.getByRole('listbox', {
          name: 'Key Serde',
        })
      ).toHaveTextContent('String');
    });

    it('should use valueSerde from URL params', async () => {
      await renderComponent(null, 'valueSerde=String');

      expect(
        screen.getByRole('listbox', {
          name: 'Value Serde',
        })
      ).toHaveTextContent('String');
    });

    it('should use both keySerde and valueSerde from URL params', async () => {
      await renderComponent(null, 'keySerde=String&valueSerde=String');

      expect(
        screen.getByRole('listbox', {
          name: 'Key Serde',
        })
      ).toHaveTextContent('String');

      expect(
        screen.getByRole('listbox', {
          name: 'Value Serde',
        })
      ).toHaveTextContent('String');
    });

    it('should submit with serde values from URL params', async () => {
      await renderComponent(null, 'keySerde=String&valueSerde=String');

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({
          keySerde: 'String',
          valueSerde: 'String',
        })
      );
    });

    it('should prefer messageData over URL params', async () => {
      // messageData (reproducing a message) should always win over URL params
      const messageData: Partial<MessageFormData> = {
        keySerde: 'Int32',
        valueSerde: 'Int64',
      };
      await renderComponent(messageData, 'keySerde=String&valueSerde=String');

      // messageData should win over URL params
      expect(
        screen.getByRole('listbox', {
          name: 'Key Serde',
        })
      ).toHaveTextContent('Int32');

      expect(
        screen.getByRole('listbox', {
          name: 'Value Serde',
        })
      ).toHaveTextContent('Int64');
    });
  });

  describe('subject fields with SchemaRegistry', () => {
    beforeEach(() => {
      (useSerdes as jest.Mock).mockImplementation(() => ({
        data: serdesPayloadWithSchemaRegistry,
      }));
    });

    it('should show parameter field when SchemaRegistry is selected for key', async () => {
      await renderComponent();

      // Select SchemaRegistry for key
      await userEvent.click(screen.getByRole('listbox', { name: 'Key Serde' }));
      await userEvent.click(
        screen.getByRole('option', { name: 'SchemaRegistry' })
      );

      // Parameter field should appear (label from visibleName)
      await waitFor(() => {
        expect(screen.getByText('subject')).toBeInTheDocument();
      });
    });

    it('should show parameter field when SchemaRegistry is selected for value', async () => {
      await renderComponent();

      // Select SchemaRegistry for value
      await userEvent.click(
        screen.getByRole('listbox', { name: 'Value Serde' })
      );
      await userEvent.click(
        screen.getByRole('option', { name: 'SchemaRegistry' })
      );

      // Parameter field should appear (label from visibleName)
      await waitFor(() => {
        expect(screen.getByText('subject')).toBeInTheDocument();
      });
    });

    it('should not show parameter fields when non-SchemaRegistry serde is selected', async () => {
      await renderComponent();

      // By default, Int32/Int64 are selected (preferred), not SchemaRegistry
      expect(screen.queryByText('subject')).not.toBeInTheDocument();
    });

    it('should submit with keySerdeProperties when SchemaRegistry key is selected', async () => {
      await renderComponent();

      // Select SchemaRegistry for key
      await userEvent.click(screen.getByRole('listbox', { name: 'Key Serde' }));
      await userEvent.click(
        screen.getByRole('option', { name: 'SchemaRegistry' })
      );

      // Wait for parameter field to appear and type a value
      await waitFor(() => {
        expect(screen.getByText('subject')).toBeInTheDocument();
      });

      const keySubjectInput = screen.getByPlaceholderText('Search subject...');
      await userEvent.type(keySubjectInput, 'user-key');

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({
          keySerde: 'SchemaRegistry',
          keySerdeProperties: { subject: 'user-key' },
        })
      );
    });

    it('should submit with valueSerdeProperties when SchemaRegistry value is selected', async () => {
      await renderComponent();

      // Select SchemaRegistry for value
      await userEvent.click(
        screen.getByRole('listbox', { name: 'Value Serde' })
      );
      await userEvent.click(
        screen.getByRole('option', { name: 'SchemaRegistry' })
      );

      // Wait for parameter field to appear and type a value
      await waitFor(() => {
        expect(screen.getByText('subject')).toBeInTheDocument();
      });

      const valueSubjectInputs =
        screen.getAllByPlaceholderText('Search subject...');
      const valueSubjectInput =
        valueSubjectInputs[valueSubjectInputs.length - 1];
      await userEvent.type(valueSubjectInput, 'user-value');

      const submitButton = screen.getByRole('button', {
        name: 'Produce Message',
      });
      await userEvent.click(submitButton);

      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({
          valueSerde: 'SchemaRegistry',
          valueSerdeProperties: { subject: 'user-value' },
        })
      );
    });
  });

  describe('JSON formatting and validation', () => {
    interface AceDomElement extends HTMLElement {
      env?: {
        editor?: {
          session?: {
            $modeId?: string;
          };
          setValue?: (val: string, cursorPos?: number) => void;
        };
      };
    }

    const getEditorMode = (id: string) =>
      (document.getElementById(id) as AceDomElement | null)?.env?.editor
        ?.session?.$modeId;

    const getLastAlertCall = () => {
      const { calls } = (showAlert as Mock).mock;
      return calls[calls.length - 1] as [
        string,
        { id?: string; title?: string; message: React.ReactNode },
      ];
    };

    it('renders Format JSON buttons for key, value, and headers fields', async () => {
      await renderComponent();

      expect(
        screen.getByRole('button', { name: 'Format JSON for key field' })
      ).toBeEnabled();
      expect(
        screen.getByRole('button', { name: 'Format JSON for value field' })
      ).toBeEnabled();
      expect(
        screen.getByRole('button', { name: 'Format JSON for headers field' })
      ).toBeEnabled();
    });

    it('formats key, value, and headers fields including 64-bit integers and submits formatted JSON', async () => {
      await renderComponent({
        key: '{"id":9007199254740993}',
        content: '{"name":"alice","nested":{"active":true,"amount":1.00}}',
        headers: '{"x-trace":"abc"}',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Format JSON for key field' })
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Format JSON for value field' })
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Format JSON for headers field' })
      );

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({
          key: '{\n  "id": 9007199254740993\n}',
          value:
            '{\n  "name": "alice",\n  "nested": {\n    "active": true,\n    "amount": 1.00\n  }\n}',
          headers: { 'x-trace': 'abc' },
        })
      );
    });

    it('preserves invalid JSON and surfaces Format Error alert with error details', async () => {
      await renderComponent({
        key: '{invalid-json',
        content: 'valid-text',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Format JSON for key field' })
      );

      const [alertType, alertOptions] = getLastAlertCall();
      expect(alertType).toBe('error');
      expect(alertOptions.id).toBe('format-error-key');
      expect(alertOptions.title).toBe('Format Error');
      expect(String(alertOptions.message)).toMatch(/^Cannot format Key: .+/);

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );
      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({ key: '{invalid-json' })
      );
    });

    it('surfaces warning alert when formatting an empty field', async () => {
      (useSerdes as jest.Mock).mockImplementation(() => ({
        data: {
          key: [{ name: 'String', preferred: true }],
          value: [{ name: 'String', preferred: true }],
        },
      }));
      await renderComponent();

      await userEvent.click(
        screen.getByRole('button', { name: 'Format JSON for key field' })
      );

      expect(showAlert).toHaveBeenCalledWith('warning', {
        id: 'format-empty-key',
        title: 'Nothing to format',
        message: 'Key field is empty',
      });
    });

    it('keeps untouched headers undefined when Format JSON is clicked on Headers', async () => {
      await renderComponent({
        key: 'k',
        content: 'v',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Format JSON for headers field' })
      );
      expect(showAlert).not.toHaveBeenCalled();

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({ headers: undefined })
      );
    });

    it('uses json5 mode for JSON values and reverts to text mode when edited to plain text', async () => {
      await renderComponent({
        key: '{"id":1}',
        content: 'plain-text',
        keySerde: 'String',
        valueSerde: 'String',
      });

      expect(getEditorMode('key')).toBe('ace/mode/json5');
      expect(getEditorMode('content')).toBe('ace/mode/text');

      const keyEditor = document.getElementById('key') as AceDomElement | null;
      keyEditor?.env?.editor?.setValue?.('plain-text', 1);

      await waitFor(() => {
        expect(getEditorMode('key')).toBe('ace/mode/text');
      });
    });

    it('validates JSON fields before submission only when checkbox is enabled', async () => {
      await renderComponent({
        key: 'not-json',
        content: '{bad-json',
        keySerde: 'String',
        valueSerde: 'String',
      });

      const validateCheckbox = screen.getByRole('checkbox', {
        name: 'Validate JSON before submission',
      });
      expect(validateCheckbox).not.toBeChecked();

      await userEvent.click(validateCheckbox);
      expect(validateCheckbox).toBeChecked();

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).not.toHaveBeenCalled();
      const [alertType, alertOptions] = getLastAlertCall();
      expect(alertType).toBe('error');
      expect(alertOptions.title).toBe('Validation Error');
      const { container } = render(<div>{alertOptions.message}</div>);
      expect(container).toHaveTextContent(/Invalid JSON in Key field: .+/);
      expect(container).toHaveTextContent(/Invalid JSON in Value field: .+/);

      await userEvent.click(validateCheckbox);
      expect(validateCheckbox).not.toBeChecked();

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );
      expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
    });

    it('allows empty optional fields when JSON validation checkbox is enabled', async () => {
      (useSerdes as jest.Mock).mockImplementation(() => ({
        data: {
          key: [{ name: 'String', preferred: true }],
          value: [{ name: 'String', preferred: true }],
        },
      }));
      await renderComponent({
        key: '',
        content: '{"ok":true}',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('checkbox', {
          name: 'Validate JSON before submission',
        })
      );
      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
    });

    it('resets validateJson checkbox after submission when keepContents is disabled', async () => {
      await renderComponent({
        key: '{"id":1}',
        content: '{"ok":true}',
        keySerde: 'String',
        valueSerde: 'String',
      });

      const validateCheckbox = screen.getByRole('checkbox', {
        name: 'Validate JSON before submission',
      });
      await userEvent.click(validateCheckbox);
      expect(validateCheckbox).toBeChecked();

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      await waitFor(() => {
        expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
        expect(validateCheckbox).not.toBeChecked();
      });
    });

    it('surfaces parse error details for malformed headers', async () => {
      await renderComponent({
        key: 'k',
        content: 'v',
        headers: '{bad-headers',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).not.toHaveBeenCalled();
      const [alertType, alertOptions] = getLastAlertCall();
      expect(alertType).toBe('error');
      expect(alertOptions.title).toBe('Validation Error');
      const { container } = render(<div>{alertOptions.message}</div>);
      expect(container).toHaveTextContent(/^Wrong header format: .+/);
    });

    it('rejects non-object JSON headers and treats whitespace-only headers as undefined', async () => {
      await renderComponent({
        key: 'k',
        content: 'v',
        headers: '[1, 2]',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).not.toHaveBeenCalled();
      const [, alertOptions] = getLastAlertCall();
      const { container } = render(<div>{alertOptions.message}</div>);
      expect(container).toHaveTextContent(
        'Wrong header format: headers must be a JSON object'
      );
    });

    it('treats whitespace-only headers as undefined on submit', async () => {
      await renderComponent({
        key: 'k',
        content: 'v',
        headers: '   ',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      expect(sendTopicMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({ headers: undefined })
      );
    });

    it('keeps sidebar open when message submission fails', async () => {
      sendTopicMessageMock.mockRejectedValueOnce(new Error('Network error'));
      await renderComponent({
        key: 'k',
        content: 'v',
        headers: '{"valid":"header"}',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      await waitFor(() => {
        expect(sendTopicMessageMock).toHaveBeenCalledTimes(1);
      });
      expect(mockOnSubmit).not.toHaveBeenCalled();
    });

    it('disables Format JSON buttons while submission is in progress', async () => {
      let resolveSubmit: () => void = () => {};
      sendTopicMessageMock.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            resolveSubmit = resolve;
          })
      );

      await renderComponent({
        key: 'k',
        content: 'v',
        keySerde: 'String',
        valueSerde: 'String',
      });

      await userEvent.click(
        screen.getByRole('button', { name: 'Produce Message' })
      );

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Format JSON for key field' })
        ).toBeDisabled();
        expect(
          screen.getByRole('button', { name: 'Format JSON for value field' })
        ).toBeDisabled();
        expect(
          screen.getByRole('button', { name: 'Format JSON for headers field' })
        ).toBeDisabled();
      });

      resolveSubmit();
      await waitFor(() => {
        expect(mockOnSubmit).toHaveBeenCalledTimes(1);
      });
    });

    it('applies vertical resize styling to key and headers editor wrappers', async () => {
      await renderComponent();
      const keyEditor = document.getElementById('key');
      const headersEditor = document.getElementById('headers');

      expect(keyEditor).toBeInTheDocument();
      expect(headersEditor).toBeInTheDocument();
      expect(keyEditor?.parentElement).toHaveStyleRule('resize', 'vertical', {
        modifier: '.ace_editor',
      });
      expect(headersEditor?.parentElement).toHaveStyleRule(
        'resize',
        'vertical',
        {
          modifier: '.ace_editor',
        }
      );
    });
  });
});
