import styled from 'styled-components';
import { Button } from 'components/common/Button/Button';

export const Wrapper = styled.div`
  display: block;
  border-radius: 6px;
`;

export const Columns = styled.div`
  margin: -0.75rem;
  margin-bottom: 0.75rem;
  display: flex;
  flex-direction: column;
  padding: 0.75rem;
  gap: 8px;

  @media screen and (min-width: 769px) {
    display: flex;
  }
`;
export const Flex = styled.div`
  display: flex;
  flex-direction: row;
  gap: 8px;
  @media screen and (max-width: 1200px) {
    flex-direction: column;
  }
`;
export const FlexItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 18rem;
  @media screen and (max-width: 1450px) {
    width: 50%;
  }
  @media screen and (max-width: 1200px) {
    width: 100%;
  }
`;

export const FieldGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

export const FieldHeader = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

export const FormatButton = styled(Button)`
  font-size: 12px;

  &:focus-visible {
    outline: 2px solid
      ${({ theme }) => theme.button.primary.backgroundColor.normal};
    outline-offset: 2px;
  }
`;

export const ResizableEditorWrapper = styled.div`
  .ace_editor {
    resize: vertical;
    min-height: 40px;
    max-height: 400px;
    overflow: hidden;
  }
`;

export const CheckboxRow = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
`;
