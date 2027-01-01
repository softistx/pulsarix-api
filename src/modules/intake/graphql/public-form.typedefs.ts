import { publicSigningTypeDefs } from "./public-signing.typedefs";
// The form a widget key shows, on /public/graphql (appended to
// graphql/public.typedefs.ts). Texts are resolved to one string: the language
// asked, else the form's main language. The list sizes are the real ones: at
// most 8 groups and 30 fields a form, 5 choices a field as in forms.graphqls.

import { publicTypeDefs } from "./public.typedefs";
import { publicAnswerTypeDefs } from "./public-answers.typedefs";
import { publicLinkTypeDefs } from "./public-link.typedefs";
import { publicTextsTypeDefs } from "./public-texts.typedefs";

export const publicFormTypeDefs = /* GraphQL */ `
  extend type Query {
    "What \`widgetConfig\` answers, and the published forms of the key."
    widgetForm(publicKey: String!): WidgetFormConfig!
  }

  type WidgetFormConfig {
    projectName: String
    locale: String!
    enabled: Boolean!
    "Whether to show the screenshot and file controls."
    attachments: Boolean!
    "The first of \`forms\`. Null: show the built-in form."
    form: PublicForm
    "The forms the key offers, in order; empty: no usable form, or a key that is off."
    forms: [PublicForm!]! @listSize(assumedSize: 10)
  }

  type PublicForm {
    id: ID!
    "The published version answers are sent with."
    formVersionId: ID!
    title: String!
    intro: String
    thanks: String
    groups: [PublicFormGroup!]! @listSize(assumedSize: 8)
  }

  "What a block shows."
  enum PublicBlockKind {
    text
    heading
    callout
    separator
  }

  "How a \`callout\` block stands out."
  enum PublicCalloutTone {
    info
    warning
    important
  }

  "Shown between the questions, on a whole row; nobody answers it."
  type PublicFormBlock {
    id: ID!
    kind: PublicBlockKind!
    "Set on a \`callout\` only."
    tone: PublicCalloutTone
    """
    Plain on a \`heading\`, else a Markdown subset (bold, italic, lists, links),
    never HTML. Null on a \`separator\`.
    """
    text: String
    "Null is always shown; it reads the answers of questions above."
    condition: PublicFormCondition
  }

  type PublicFormGroup {
    id: ID!
    title: String
    help: String
    "Null is always shown; a hidden group hides its questions."
    condition: PublicFormCondition
    "As \`PublicFormField.types\`."
    types: [ReportType!]! @listSize(assumedSize: 3)
    "The grid's columns on a wide form; null on a form older than the grid."
    columns: Int
    fields: [PublicFormField!]! @listSize(assumedSize: 4)
    blocks: [PublicFormBlock!]! @listSize(assumedSize: 2)
    "The ids of the questions and blocks, as displayed."
    order: [ID!]! @listSize(assumedSize: 6)
  }

  "Where a field's answer goes: a property of the request, or a project field."
  enum PublicFormSource {
    title
    description
    type
    impact
    email
    attachments
    custom
  }

  "What a \`custom\` field takes."
  enum PublicFieldKind {
    text
    number
    date
    singleChoice
    multiChoice
  }

  "The share of a row a single-line field takes; \`auto\` pairs short ones."
  enum PublicFieldWidth {
    auto
    third
    half
    twoThirds
    full
  }

  "Whether every rule of a condition must hold, or one of them."
  enum PublicConditionMatch {
    all
    any
  }

  enum PublicConditionOperator {
    in
    notIn
    greaterThan
    lessThan
    filled
    empty
  }

  "A test of the answer of a question above; \`type\` is the request's type."
  type PublicConditionRule {
    "The question's \`code\`."
    question: String!
    operator: PublicConditionOperator!
    "Option codes, a number or a \`YYYY-MM-DD\` date."
    values: [String!]! @listSize(assumedSize: 3)
  }

  "When a group or a question is shown. A hidden one has no answer."
  type PublicFormCondition {
    match: PublicConditionMatch!
    rules: [PublicConditionRule!]! @listSize(assumedSize: 2)
  }

  type PublicFormField {
    id: ID!
    "What conditions name the question by."
    code: String!
    "Null is always shown."
    condition: PublicFormCondition
    source: PublicFormSource!
    "Set on \`custom\` fields only."
    kind: PublicFieldKind
    required: Boolean!
    "Not drawn: the host page fills it by \`hostKey\`."
    hidden: Boolean!
    "A \`text\` answer drawn on several lines."
    multiline: Boolean!
    width: PublicFieldWidth!
    "The columns it takes of its group's; null on a form older than the grid."
    span: Int
    "Starts a row, even where it would fit on the one before."
    newLine: Boolean!
    "The request types \`condition\` limits it to, when it says nothing else."
    types: [ReportType!]! @listSize(assumedSize: 3)
    hostKey: String
    label: String!
    help: String
    "What a choice field offers (\`type\`, \`impact\`, a custom choice); empty otherwise."
    choices: [PublicFormChoice!]! @listSize(assumedSize: 5)
  }

  type PublicFormChoice {
    "A request type or impact, else the project field's option id."
    id: ID!
    "What a condition's values name the choice by."
    code: String!
    label: String!
    "A custom field's option colour; null otherwise."
    colour: String
  }
`;

// The whole SDL of /public/graphql.
export const publicSDL =
  publicTypeDefs +
  publicFormTypeDefs +
  publicLinkTypeDefs +
  publicAnswerTypeDefs +
  publicTextsTypeDefs +
  publicSigningTypeDefs;
