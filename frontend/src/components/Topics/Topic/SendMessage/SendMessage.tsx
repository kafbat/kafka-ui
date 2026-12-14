import React from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { useSearchParams } from 'react-router-dom';
import { RouteParamsClusterTopic } from 'lib/paths';
import { Button } from 'components/common/Button/Button';
import Editor from 'components/common/Editor/Editor';
import InputWithOptions from 'components/common/InputWithOptions/InputWithOptions';
import Select from 'components/common/Select/Select';
import Switch from 'components/common/Switch/Switch';
import Tooltip from 'components/common/Tooltip/Tooltip';
import InfoIcon from 'components/common/Icons/InfoIcon';
import useAppParams from 'lib/hooks/useAppParams';
import { showAlert } from 'lib/errorHandling';
import { useSendMessage, useTopicDetails } from 'lib/hooks/api/topics';
import { InputLabel } from 'components/common/Input/InputLabel.styled';
import { useSerdes } from 'lib/hooks/api/topicMessages';
import {
  SerdeDescription,
  SerdeParameter,
  SerdeUsage,
} from 'generated-sources';
import { MessageFormData } from 'lib/interfaces/message';

import * as S from './SendMessage.styled';
import {
  formatJsonString,
  getDefaultValues,
  getPartitionOptions,
  getSerdeOptions,
  looksLikeJson,
  MessageJsonField,
  validateBySchema,
  validateJsonField,
} from './utils';

interface SendMessageProps {
  closeSidebar: () => void;
  messageData?: Partial<MessageFormData> | null;
}

const FIELD_LABELS: Record<MessageJsonField, string> = {
  key: 'Key',
  content: 'Value',
  headers: 'Headers',
};

const getSerdeParameters = (
  serdeName: string | undefined,
  serdeList: SerdeDescription[] | undefined
): SerdeParameter[] => {
  if (!serdeName || !serdeList) return [];
  const serde = serdeList.find((s) => s.name === serdeName);
  return serde?.parameters ?? [];
};

const SendMessage: React.FC<SendMessageProps> = ({
  closeSidebar,
  messageData = null,
}) => {
  const { clusterName, topicName } = useAppParams<RouteParamsClusterTopic>();
  const [searchParams] = useSearchParams();
  const urlKeySerde = searchParams.get('keySerde');
  const urlValueSerde = searchParams.get('valueSerde');
  const { data: topic } = useTopicDetails({ clusterName, topicName });
  const { data: serdes = {} } = useSerdes({
    clusterName,
    topicName,
    use: SerdeUsage.SERIALIZE,
  });
  const sendMessage = useSendMessage({ clusterName, topicName });
  const defaultValues = React.useMemo(() => getDefaultValues(serdes), [serdes]);
  const partitionOptions = React.useMemo(
    () => getPartitionOptions(topic?.partitions || []),
    [topic]
  );

  const formDefaults = React.useMemo(
    () => ({
      ...defaultValues,
      ...(urlKeySerde ? { keySerde: urlKeySerde } : {}),
      ...(urlValueSerde ? { valueSerde: urlValueSerde } : {}),
      partition: Number(partitionOptions[0]?.value || 0),
      keepContents: false,
      ...messageData,
    }),
    [defaultValues, partitionOptions, messageData, urlKeySerde, urlValueSerde]
  );

  const {
    handleSubmit,
    formState: { isSubmitting },
    control,
    setValue,
    getValues,
  } = useForm<MessageFormData>({
    mode: 'onChange',
    defaultValues: formDefaults,
  });

  const [validateJson, setValidateJson] = React.useState(false);

  const handleFormatJson = React.useCallback(
    (field: MessageJsonField) => {
      const rawValue = getValues(field);
      const currentValue =
        field === 'headers' ? rawValue || '{}' : rawValue || '';

      if (!currentValue.trim()) {
        showAlert('warning', {
          id: `format-empty-${field}`,
          title: 'Nothing to format',
          message: `${FIELD_LABELS[field]} field is empty`,
        });
        return;
      }

      const { formatted, error } = formatJsonString(currentValue);
      if (error) {
        showAlert('error', {
          id: `format-error-${field}`,
          title: 'Format Error',
          message: `Cannot format ${FIELD_LABELS[field]}: ${error}`,
        });
        return;
      }

      if (formatted !== currentValue) {
        setValue(field, formatted, { shouldDirty: true });
      }
    },
    [getValues, setValue]
  );

  const keySerde = useWatch({ control, name: 'keySerde' });
  const valueSerde = useWatch({ control, name: 'valueSerde' });

  const keySerdeParameters = React.useMemo(
    () => getSerdeParameters(keySerde, serdes.key),
    [keySerde, serdes.key]
  );

  const valueSerdeParameters = React.useMemo(
    () => getSerdeParameters(valueSerde, serdes.value),
    [valueSerde, serdes.value]
  );

  const prevKeySerde = React.useRef(keySerde);
  React.useEffect(() => {
    if (prevKeySerde.current !== keySerde) {
      setValue('keySerdeParams', undefined);
      prevKeySerde.current = keySerde;
    }
  }, [keySerde, setValue]);

  const prevValueSerde = React.useRef(valueSerde);
  React.useEffect(() => {
    if (prevValueSerde.current !== valueSerde) {
      setValue('valueSerdeParams', undefined);
      prevValueSerde.current = valueSerde;
    }
  }, [valueSerde, setValue]);

  const renderParameters = (
    parameters: SerdeParameter[],
    prefix: 'keySerdeParams' | 'valueSerdeParams'
  ) => {
    return parameters.map((param) => {
      if (!param.allowedValues || param.allowedValues.length === 0) return null;
      const fieldName = `${prefix}.${param.name}`;
      const label = param.visibleName || param.name;
      const options = param.allowedValues.map((v) => ({
        label: v,
        value: v,
      }));
      return (
        <div key={fieldName}>
          <InputLabel>{label}</InputLabel>
          <Controller
            control={control}
            name={fieldName as keyof MessageFormData}
            render={({ field: { name, onChange, value } }) => (
              <InputWithOptions
                name={name}
                onChange={onChange}
                minWidth="100%"
                options={options}
                value={value as string}
                placeholder={`Search ${label.toLowerCase()}...`}
                inputSize="L"
              />
            )}
          />
        </div>
      );
    });
  };

  const submit = async ({
    keySerde: formKeySerde,
    valueSerde: formValueSerde,
    key,
    content,
    headers,
    partition,
    keySerdeParams,
    valueSerdeParams,
    keepContents,
  }: MessageFormData) => {
    let errors: string[] = [];

    if (validateJson) {
      const keyError = validateJsonField(key, FIELD_LABELS.key);
      const contentError = validateJsonField(content, FIELD_LABELS.content);
      if (keyError) errors.push(keyError);
      if (contentError) errors.push(contentError);
    }

    if (formKeySerde) {
      const selectedKeySerde = serdes.key?.find((k) => k.name === formKeySerde);
      errors = [
        ...errors,
        ...validateBySchema(key, selectedKeySerde?.schema, 'key'),
      ];
    }

    if (formValueSerde) {
      const selectedValue = serdes.value?.find(
        (v) => v.name === formValueSerde
      );
      errors = [
        ...errors,
        ...validateBySchema(content, selectedValue?.schema, 'content'),
      ];
    }

    let parsedHeaders;
    if (headers && headers.trim() !== '') {
      try {
        parsedHeaders = JSON.parse(headers);
        if (
          typeof parsedHeaders !== 'object' ||
          parsedHeaders === null ||
          Array.isArray(parsedHeaders)
        ) {
          errors.push('Wrong header format: headers must be a JSON object');
        }
      } catch (e) {
        const detail = e instanceof Error ? e.message : 'Invalid JSON';
        errors.push(`Wrong header format: ${detail}`);
      }
    }

    if (errors.length > 0) {
      showAlert('error', {
        id: `${clusterName}-${topicName}-createTopicMessageError`,
        title: 'Validation Error',
        message: (
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ),
      });
      return;
    }
    try {
      await sendMessage.mutateAsync({
        key: key || null,
        value: content || null,
        headers: parsedHeaders,
        partition: partition || 0,
        keySerde: formKeySerde,
        valueSerde: formValueSerde,
        ...(keySerdeParams && Object.keys(keySerdeParams).length > 0
          ? { keySerdeProperties: keySerdeParams }
          : {}),
        ...(valueSerdeParams && Object.keys(valueSerdeParams).length > 0
          ? { valueSerdeProperties: valueSerdeParams }
          : {}),
      });
      if (!keepContents) {
        setValue('key', defaultValues.key || '');
        setValue('content', defaultValues.content || '');
        setValue('headers', defaultValues.headers || '');
        setValidateJson(false);
        closeSidebar();
      }
    } catch {
      // Server error alerts are surfaced by useSendMessage's onError handler; keep sidebar open.
    }
  };

  const renderEditorField = ({
    name,
    height,
    fallbackValue,
    resizable = false,
  }: {
    name: MessageJsonField;
    height: string;
    fallbackValue?: string;
    resizable?: boolean;
  }) => {
    const label = FIELD_LABELS[name];

    return (
      <S.FieldGroup key={name}>
        <S.FieldHeader>
          <InputLabel>{label}</InputLabel>
          <S.FormatButton
            buttonSize="S"
            buttonType="secondary"
            onClick={() => handleFormatJson(name)}
            aria-label={`Format JSON for ${label.toLowerCase()} field`}
            type="button"
            disabled={isSubmitting}
          >
            Format JSON
          </S.FormatButton>
        </S.FieldHeader>
        <Controller
          control={control}
          name={name}
          render={({ field: { name: fieldName, onChange, value } }) => {
            const displayValue =
              fallbackValue !== undefined ? value || fallbackValue : value;

            const editor = (
              <Editor
                readOnly={isSubmitting}
                name={fieldName}
                onChange={onChange}
                value={displayValue}
                height={height}
                mode={looksLikeJson(displayValue) ? 'json5' : 'text'}
                setOptions={{
                  useWorker: false,
                }}
              />
            );

            return resizable ? (
              <S.ResizableEditorWrapper>{editor}</S.ResizableEditorWrapper>
            ) : (
              editor
            );
          }}
        />
      </S.FieldGroup>
    );
  };

  return (
    <S.Wrapper>
      <form onSubmit={handleSubmit(submit)}>
        <S.Columns>
          <S.FlexItem>
            <InputLabel id="partitionOptionsLabel">Partition</InputLabel>
            <Controller
              control={control}
              name="partition"
              render={({ field: { name, onChange, value } }) => (
                <Select
                  id="selectPartitionOptions"
                  aria-labelledby="partitionOptionsLabel"
                  name={name}
                  onChange={onChange}
                  minWidth="100%"
                  options={partitionOptions}
                  value={value}
                />
              )}
            />
          </S.FlexItem>
          <S.Flex>
            <S.FlexItem>
              <div>
                <InputLabel id="keySerdeOptionsLabel">Key Serde</InputLabel>
                <Controller
                  control={control}
                  name="keySerde"
                  render={({ field: { name, onChange, value } }) => (
                    <Select
                      id="selectKeySerdeOptions"
                      aria-labelledby="keySerdeOptionsLabel"
                      name={name}
                      onChange={onChange}
                      minWidth="100%"
                      options={getSerdeOptions(serdes.key || [])}
                      value={value}
                    />
                  )}
                />
              </div>
              {renderParameters(keySerdeParameters, 'keySerdeParams')}
            </S.FlexItem>
            <S.FlexItem>
              <div>
                <InputLabel id="valueSerdeOptionsLabel">Value Serde</InputLabel>
                <Controller
                  control={control}
                  name="valueSerde"
                  render={({ field: { name, onChange, value } }) => (
                    <Select
                      id="selectValueSerdeOptions"
                      aria-labelledby="valueSerdeOptionsLabel"
                      name={name}
                      onChange={onChange}
                      minWidth="100%"
                      options={getSerdeOptions(serdes.value || [])}
                      value={value}
                    />
                  )}
                />
              </div>
              {renderParameters(valueSerdeParameters, 'valueSerdeParams')}
            </S.FlexItem>
          </S.Flex>
        </S.Columns>
        <S.Columns>
          {renderEditorField({ name: 'key', height: '40px', resizable: true })}
          {renderEditorField({ name: 'content', height: '280px' })}
        </S.Columns>
        <S.Columns>
          {renderEditorField({
            name: 'headers',
            height: '40px',
            fallbackValue: '{}',
            resizable: true,
          })}
        </S.Columns>
        <S.Columns>
          <S.CheckboxRow>
            <InputLabel>
              <input
                type="checkbox"
                name="validateJson"
                checked={validateJson}
                onChange={(e) => setValidateJson(e.target.checked)}
              />
              Validate JSON before submission
            </InputLabel>
            <Tooltip
              value={<InfoIcon />}
              content="When enabled, non-empty Key and Value fields must contain valid JSON before sending."
            />
          </S.CheckboxRow>
          <S.Flex>
            <Controller
              control={control}
              name="keepContents"
              render={({ field: { name, onChange, value } }) => (
                <Switch name={name} onChange={onChange} checked={value} />
              )}
            />
            <InputLabel>Keep contents after producing a message</InputLabel>
            <Tooltip
              value={<InfoIcon />}
              content="When enabled, the form will remain populated after sending a message."
            />
          </S.Flex>
        </S.Columns>
        <Button
          buttonSize="M"
          buttonType="primary"
          type="submit"
          disabled={isSubmitting}
        >
          Produce Message
        </Button>
      </form>
    </S.Wrapper>
  );
};

export default SendMessage;
