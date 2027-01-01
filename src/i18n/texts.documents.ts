// The refusals of the documents module.
export const documentsTexts = {
  en: {
    "documents.errors.not-found": "This document template does not exist.",
    "documents.errors.stale-version":
      "This template was changed meanwhile. Reload it and try again.",
    "documents.errors.archived":
      "This template is archived. Restore it to change it.",
    "documents.errors.too-many":
      "You have reached the limit of {max} templates.",
    "documents.errors.too-many-fields":
      "This form makes more than {max} fields, too many for one document.",
    "documents.errors.signature-required":
      "Add at least one signature field before publishing.",
    "documents.errors.file-not-found": "This file does not exist.",
    "documents.errors.too-large": "The PDF must be {max} MB at most.",
    "documents.errors.unreadable": "This file is not a readable PDF.",
    "documents.errors.encrypted":
      "This PDF is protected by a password or restrictions. Upload an unprotected copy.",
    "documents.errors.already-signed":
      "This PDF is already signed. Upload an unsigned copy.",
    "documents.errors.too-many-pages": "The PDF must have {max} pages at most.",
    "documents.errors.not-published":
      "Publish this template before sending it.",
    "documents.errors.sending-not-found": "This sent document does not exist.",
    "documents.errors.sending-closed":
      "This is no longer possible: the document has been signed, declined, cancelled or has expired.",
    "documents.errors.link-not-found": "This link is not valid.",
    "documents.errors.link-closed":
      "This document can no longer be opened with this link.",
    "documents.errors.origin-not-allowed":
      "This request is not allowed from here.",
    "documents.errors.signing-failed":
      "The document could not be signed just now. Nothing was signed: try again.",
    "documents.errors.unsupported-characters":
      "This contains characters the document cannot show.",
  },
  fr: {
    "documents.errors.not-found": "Ce modèle de document n’existe pas.",
    "documents.errors.stale-version":
      "Ce modèle a été modifié entre-temps. Rechargez-le puis réessayez.",
    "documents.errors.archived":
      "Ce modèle est archivé. Restaurez-le pour le modifier.",
    "documents.errors.too-many":
      "Vous avez atteint la limite de {max} modèles.",
    "documents.errors.too-many-fields":
      "Ce formulaire donne plus de {max} champs, trop pour un seul document.",
    "documents.errors.signature-required":
      "Ajoutez au moins un champ de signature avant de publier.",
    "documents.errors.file-not-found": "Ce fichier n’existe pas.",
    "documents.errors.too-large": "Le PDF doit faire {max} Mo au maximum.",
    "documents.errors.unreadable": "Ce fichier n’est pas un PDF lisible.",
    "documents.errors.encrypted":
      "Ce PDF est protégé par un mot de passe ou des restrictions. Importez une copie non protégée.",
    "documents.errors.already-signed":
      "Ce PDF est déjà signé. Importez une copie non signée.",
    "documents.errors.too-many-pages":
      "Le PDF doit compter {max} pages au maximum.",
    "documents.errors.not-published": "Publiez ce modèle avant de l’envoyer.",
    "documents.errors.sending-not-found": "Ce document envoyé n’existe pas.",
    "documents.errors.sending-closed":
      "Ce n’est plus possible : le document a été signé, refusé, annulé ou a expiré.",
    "documents.errors.link-not-found": "Ce lien n’est pas valide.",
    "documents.errors.link-closed":
      "Ce document ne peut plus être ouvert avec ce lien.",
    "documents.errors.origin-not-allowed":
      "Cette requête n’est pas autorisée depuis cet endroit.",
    "documents.errors.signing-failed":
      "Le document n’a pas pu être signé. Rien n’a été signé : réessayez.",
    "documents.errors.unsupported-characters":
      "Ce texte contient des caractères que le document ne peut pas afficher.",
  },
};

// What a signer accepts and what the evidence page says.
export const documentsWords = {
  en: {
    "document.form.signature": "Your signature",
    "document.form.callout.info": "Information",
    "document.form.callout.warning": "Warning",
    "document.form.callout.important": "Important",
    "document.consent":
      "I agree to sign this document with a simple electronic signature, and I confirm that what I entered is correct.",
    "document.evidence.title": "Signature evidence",
    "document.evidence.subtitle": "Simple electronic signature",
    "document.evidence.document": "Document",
    "document.evidence.organisation": "Organisation",
    "document.evidence.signer": "Signer",
    "document.evidence.email": "E-mail address",
    "document.evidence.sent": "Sent",
    "document.evidence.opened": "Opened",
    "document.evidence.signed": "Signed",
    "document.evidence.ip": "IP address",
    "document.evidence.consent": "Consent accepted",
    "document.evidence.source": "SHA-256 of the source document",
    "document.evidence.filled": "SHA-256 of the filled and signed pages",
    "document.evidence.reference": "Reference",
    "document.evidence.footnote":
      "This page records a simple electronic signature. The e-mail that delivers the file gives the SHA-256 of the whole file, this page included.",
  },
  fr: {
    "document.form.signature": "Votre signature",
    "document.form.callout.info": "Information",
    "document.form.callout.warning": "Attention",
    "document.form.callout.important": "Important",
    "document.consent":
      "J’accepte de signer ce document par une signature électronique simple et je confirme que ce que j’ai saisi est exact.",
    "document.evidence.title": "Preuve de signature",
    "document.evidence.subtitle": "Signature électronique simple",
    "document.evidence.document": "Document",
    "document.evidence.organisation": "Organisation",
    "document.evidence.signer": "Signataire",
    "document.evidence.email": "Adresse e-mail",
    "document.evidence.sent": "Envoyé",
    "document.evidence.opened": "Ouvert",
    "document.evidence.signed": "Signé",
    "document.evidence.ip": "Adresse IP",
    "document.evidence.consent": "Consentement accepté",
    "document.evidence.source": "SHA-256 du document source",
    "document.evidence.filled": "SHA-256 des pages remplies et signées",
    "document.evidence.reference": "Référence",
    "document.evidence.footnote":
      "Cette page consigne une signature électronique simple. L’e-mail qui remet le fichier donne le SHA-256 du fichier entier, cette page comprise.",
  },
};
