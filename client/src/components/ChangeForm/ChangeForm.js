import React, { useState, useEffect } from 'react';
import 'react-select-plus/dist/react-select-plus.css';
import { Navigate } from 'react-router-dom';
import { startSubmit, stopSubmit, SubmissionError } from 'redux-form';
import MyFetch from '../../functions';

function ChangeForm(props) {
    const [redirectToNewPage, setRedirectToNewPage] = useState(false);
    const [globalerr, setGlobalerr] = useState(null);

    const redirect = props.redirect !== 'undefined' ? props.redirect : false;
    const headline = props.id == null ? props.newheadline : props.updateheadline;

    const submitModifier = props.submitModifier
        ? props.submitModifier
        : (values) => values;

    useEffect(() => {
        if (props.id != null) {
            handleInitialize();
        }
    }, [props.id]);

    const handleInitialize = () => {
        const url = `${props.url}/${props.id}`;
        MyFetch(url)
            .then((data) => {
                if (!data) {
                    setGlobalerr('Upravovaný objekt neexistuje');
                }
                if (data.pairprop) {
                    data.pairprop.forEach((pair, index) => {
                        if (pair) {
                            data.pairprop[index] = { value: pair.value, ...pair._id };
                        }
                    });
                }
                props.initialize(data);
                console.log(data);
            })
            .catch((error) => {
                if (error.ok === false && error.status === 500) {
                    setGlobalerr('Chyba připojení k serveru');
                }
                console.log(error);
                console.error(error.msg);
                throw new SubmissionError({
                    _error: error.msg,
                });
            });
    };

    const submit = (values) => {
        values = submitModifier(values);
        startSubmit(props.formname);
        let url = props.url;
        let method = 'POST';
        if (values._id && values._id !== null) {
            url = `${props.url}/${values._id}`;
            method = 'PUT';
        }
        const options = {
            method,
            body: JSON.stringify(values),
        };
        return MyFetch(url, options)
            .then((data) => {
                stopSubmit(props.formname);
                setRedirectToNewPage(true);
            })
            .catch((error) => {
                if (error.ok === false && error.status === 500) {
                    setGlobalerr('Chyba připojení k serveru');
                }

                stopSubmit(props.formname);
                if (error.code === 11000) {
                    error.name = 'Položka s tímto názvem již existuje';
                    error.email = 'Uživatel s tímto emailem již existuje';

                    error.code = null;
                    if (props.url === '/api/orders') {
                        error.code = 'Objednávka s tímto kódem již existuje';
                    }
                }
                if (error.msg) {
                    error._error = error.msg;
                }
                throw new SubmissionError({
                    ...error,
                    ...error.errors,
                });
            });
    };

    const { submitSucceeded, handleSubmit, pristine, reset, submitting, error, submitFailed } = props;

    return (
        <div className="animated fadeIn">
            {redirectToNewPage && <Navigate to={redirect} />}

            <h2 className="d-print-none">{headline}</h2>

            <div className="col-sm-12 col-md-12">
                {globalerr && (
                    <div className="card card-inverse card-danger">
                        <div className="card-header">
                            <strong>{globalerr}</strong>
                        </div>
                    </div>
                )}
                <div className="card card-accent-primary">
                    <div className="card-block">
                        <form className="form-2orizontal" onSubmit={handleSubmit(submit)}>
                            {props.children}

                            {error && <strong>{error}</strong>}

                            <br />

                            <div>
                                {error && (
                                    <div className="row">
                                        <strong>{error}</strong>
                                    </div>
                                )}
                                <div className="card-footer">
                                    {!submitFailed && (
                                        <button
                                            className="btn btn-sm btn-primary"
                                            type="submit"
                                            disabled={pristine || submitting}
                                        >
                                            {submitSucceeded && <i className="fa fa-check" />}
                                            Odeslat
                                        </button>
                                    )}
                                    {submitFailed && (
                                        <button
                                            className="btn btn-sm btn-warning"
                                            type="submit"
                                            disabled={pristine || submitting}
                                        >
                                            <i className="fa fa-warning" />
                                            Odeslat
                                        </button>
                                    )}
                                    <button
                                        className="btn btn-sm btn-danger"
                                        type="button"
                                        disabled={pristine || submitting}
                                        onClick={reset}
                                    >
                                        Reset
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default ChangeForm;
