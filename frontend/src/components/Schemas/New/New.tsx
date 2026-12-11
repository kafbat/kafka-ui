import React, { useState } from 'react';
import { NewSchemaSubjectRaw } from 'lib/interfaces/schema';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import { ErrorMessage } from '@hookform/error-message';
import {
  ClusterNameRoute,
  clusterSchemaPath,
  clusterSchemasPath,
} from 'lib/paths';
import {
  CompatibilityLevelCompatibilityEnum,
  SchemaType,
} from 'generated-sources';
import { SCHEMA_NAME_VALIDATION_PATTERN } from 'lib/constants';
import { Link, useNavigate } from 'react-router-dom';
import { InputLabel } from 'components/common/Input/InputLabel.styled';
import Input from 'components/common/Input/Input';
import { FormError } from 'components/common/Input/Input.styled';
import Select from 'components/common/Select/Select';
import { Button } from 'components/common/Button/Button';
import { Textarea } from 'components/common/Textbox/Textarea.styled';
import useAppParams from 'lib/hooks/useAppParams';
import yup from 'lib/yupExtended';
import { yupResolver } from '@hookform/resolvers/yup';
import { useCreateSchema } from 'lib/hooks/api/schemas';
import { schemasApiClient } from 'lib/api';
import ResourcePageHeading from 'components/common/ResourcePageHeading/ResourcePageHeading';

import * as S from './New.styled';

const SchemaTypeOptions = [
  { value: SchemaType.AVRO, label: 'AVRO' },
  { value: SchemaType.JSON, label: 'JSON' },
  { value: SchemaType.PROTOBUF, label: 'PROTOBUF' },
];

const CompatibilityLevelOptions = Object.keys(
  CompatibilityLevelCompatibilityEnum
).map((level) => ({
  value: level as CompatibilityLevelCompatibilityEnum,
  label: level,
}));

const validationSchema = yup.object().shape({
  subject: yup
    .string()
    .required('Subject is required.')
    .matches(
      SCHEMA_NAME_VALIDATION_PATTERN,
      'Only alphanumeric, _, -, and . allowed'
    ),
  schema: yup.string().required('Schema is required.'),
  schemaType: yup.string().required('Schema Type is required.'),
});

const New: React.FC = () => {
  const { clusterName } = useAppParams<ClusterNameRoute>();
  const navigate = useNavigate();
  const { mutateAsync } = useCreateSchema(clusterName);
  const [createdSubject, setCreatedSubject] = useState<string | null>(null);
  const [compatibilityError, setCompatibilityError] = useState(false);
  const methods = useForm<NewSchemaSubjectRaw>({
    mode: 'onChange',
    defaultValues: {
      schemaType: SchemaType.AVRO,
    },
    resolver: yupResolver(validationSchema),
  });
  const {
    register,
    handleSubmit,
    control,
    formState: { isDirty, isSubmitting, errors, isValid },
  } = methods;

  const onSubmit = async ({
    subject,
    schema,
    schemaType,
    compatibilityLevel,
  }: NewSchemaSubjectRaw) => {
    if (!createdSubject) {
      await mutateAsync({ subject, schema, schemaType });
      setCreatedSubject(subject);
    }
    const subjectToUpdate = createdSubject || subject;
    if (compatibilityLevel) {
      try {
        await schemasApiClient.updateSchemaCompatibilityLevel({
          clusterName,
          subject: subjectToUpdate,
          compatibilityLevel: { compatibility: compatibilityLevel },
        });
      } catch {
        setCompatibilityError(true);
        return;
      }
    }
    navigate(clusterSchemaPath(clusterName, subjectToUpdate));
  };

  return (
    <FormProvider {...methods}>
      <ResourcePageHeading
        text="Create"
        backText="Schema Registry"
        backTo={clusterSchemasPath(clusterName)}
      />
      <S.Form onSubmit={handleSubmit(onSubmit)}>
        <div>
          <InputLabel>Subject *</InputLabel>
          <Input
            inputSize="M"
            placeholder="Schema Name"
            autoFocus
            name="subject"
            autoComplete="off"
            disabled={isSubmitting || !!createdSubject}
          />
          <FormError>
            <ErrorMessage errors={errors} name="subject" />
          </FormError>
        </div>

        <div>
          <InputLabel>Schema *</InputLabel>
          <Textarea
            {...register('schema', {
              required: 'Schema is required.',
            })}
            disabled={isSubmitting || !!createdSubject}
          />
          <FormError>
            <ErrorMessage errors={errors} name="schema" />
          </FormError>
        </div>

        <div>
          <InputLabel>Schema Type *</InputLabel>
          <Controller
            control={control}
            name="schemaType"
            defaultValue={SchemaTypeOptions[0].value}
            render={({ field: { name, onChange, value } }) => (
              <Select
                selectSize="M"
                name={name}
                value={value}
                onChange={onChange}
                minWidth="100%"
                disabled={isSubmitting || !!createdSubject}
                options={SchemaTypeOptions}
              />
            )}
          />
          <FormError>
            <ErrorMessage errors={errors} name="schemaType" />
          </FormError>
        </div>

        <div>
          <InputLabel id="compatibility-level-label">
            Compatibility level
          </InputLabel>
          <Controller
            control={control}
            name="compatibilityLevel"
            render={({ field: { name, onChange, value } }) => (
              <Select
                selectSize="M"
                name={name}
                aria-labelledby="compatibility-level-label"
                value={value}
                onChange={onChange}
                placeholder="Select Compatibility Level"
                minWidth="100%"
                disabled={isSubmitting}
                options={CompatibilityLevelOptions}
              />
            )}
          />
          {compatibilityError && (
            <FormError role="alert">
              Schema created, but its compatibility level could not be saved.
              Retry Submit to update it, or{' '}
              <Link to={clusterSchemaPath(clusterName, createdSubject || '')}>
                open the created schema
              </Link>
              .
            </FormError>
          )}
        </div>

        <Button
          buttonSize="M"
          buttonType="primary"
          type="submit"
          disabled={!isValid || isSubmitting || !isDirty}
        >
          Submit
        </Button>
      </S.Form>
    </FormProvider>
  );
};

export default New;
